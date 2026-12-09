-- ARCHITECT: общий счётчик лимитов для инстансов Vercel, которые не делят память. Таблица — одна строка на
-- ключ лимита; окно и максимум передаёт вызывающий, поэтому схема не дублирует политику лимитов в БД.
-- ARCHITECT: идемпотентно: повторный накат на существующую базу не падает и не плодит объекты.
create table if not exists public.rate_limits (
    key text primary key,
    window_start timestamptz not null default now(),
    hits int not null default 0
);

-- ARCHITECT: политик нет: таблицу трогает только security definer функция и сервисный клиент (service_role).
-- anon и authenticated доступа к строкам не получают вовсе.
alter table public.rate_limits enable row level security;

-- ARCHITECT: атомарный хит: select ... for update + update держат окно одного ключа под блокировкой строки,
-- поэтому параллельные запросы не обходят лимит. Возврат true — запрос в пределах окна; false — лимит исчерпан.
create or replace function public.rate_limit_hit(p_key text, p_window_ms int, p_max int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    r public.rate_limits%rowtype;
    t timestamptz := now();
begin
    if p_key is null or length(p_key) > 200 or p_window_ms <= 0 or p_max <= 0 then
        return false;
    end if;

    select * into r from public.rate_limits where key = p_key for update;

    if not found then
        insert into public.rate_limits(key, window_start, hits) values (p_key, t, 1);
        return true;
    end if;

    if r.window_start + (p_window_ms || ' milliseconds')::interval <= t then
        update public.rate_limits set window_start = t, hits = 1 where key = p_key;
        return true;
    end if;

    if r.hits >= p_max then
        return false;
    end if;

    update public.rate_limits set hits = hits + 1 where key = p_key;

    -- ARCHITECT: ленивая уборка: редкими пробегами удаляются окна, брошенные больше двух часов назад, поэтому
    -- таблица не растёт бесконечно без отдельного планировщика.
    if random() < 0.01 then
        delete from public.rate_limits where window_start < t - interval '2 hours';
    end if;

    return true;
end;
$$;

-- ARCHITECT: RPC вызывает только серверный сервисный клиент: пользователь с валидным токеном не должен
-- расходовать чужую или свою квоту лимитов напрямую через PostgREST.
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;
