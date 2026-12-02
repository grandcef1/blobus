-- ARCHITECT: модерация чата — состояние паузы на пользователя, а не на урок: смена сессии и перезагрузка её не
-- обходят. Счётчик считает оскорбления подряд, срок паузы задаёт сервер, а не клиент (§16.6).
-- Политика только на чтение своей строки: insert/update/delete у authenticated нет, поэтому сбросить паузу
-- клиентским ключом нельзя — пишет исключительно сервисный клиент роутера чата.
create table if not exists public.chat_moderation (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    insult_streak integer not null default 0 check (insult_streak >= 0),
    cooldown_until timestamptz,
    updated_at timestamptz not null default now()
);

alter table public.chat_moderation enable row level security;

create policy "chat_moderation_select_own"
    on public.chat_moderation
    for select
    to authenticated
    using (user_id = auth.uid());

-- ARCHITECT: service_role обходит RLS, но требует табличных прав: без GRANT серверный upsert получает
-- permission denied. Права выданы явно и идемпотентно, а запись клиенту закрыта: паузу сбрасывает только сервер.
grant select on public.chat_moderation to authenticated;
grant select, insert, update, delete on public.chat_moderation to service_role;
revoke all on public.chat_moderation from anon;
revoke insert, update, delete on public.chat_moderation from authenticated;
