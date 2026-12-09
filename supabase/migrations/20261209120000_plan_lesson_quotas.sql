-- ARCHITECT: квота выражена в уроках и сообщениях, а не в токенах: план задаёт дневной и месячный кап уроков
-- плюс дневной кап сообщений; токенный бюджет остаётся внутренним предохранителем. Значения — производное от
-- plan, их проставляет триггер провижининга, поэтому клиент лимиты не присылает и не подтверждает (§16.2).
-- ARCHITECT: схема additive и идемпотентная. Колонки daily_lessons_limit/daily_messages_limit и счётчик
-- usage_counters.messages_used уже существуют (quotas.sql, quota_first_row_limit.sql), а reserve_message уже
-- проверяет daily_messages_limit и возвращает messages_used через release_message. Здесь добавляется только
-- месячный кап уроков monthly_lessons_limit; значения free/pro проставляются для существующих строк.
alter table public.entitlements
    add column if not exists monthly_lessons_limit integer not null default 30
        check (monthly_lessons_limit >= 0);

update public.entitlements
set daily_lessons_limit = 1, monthly_lessons_limit = 30, daily_messages_limit = 60
where plan = 'free';

update public.entitlements
set daily_lessons_limit = 6, monthly_lessons_limit = 60, daily_messages_limit = 400
where plan = 'pro';

-- ARCHITECT: триггер провижининга расширен: при назначении плана проставляются лимиты урока и сообщений, как
-- и токенный бюджет. Явно переданное в UPDATE значение лимита сохраняется (тесты задают свои лимиты), как и у
-- бюджета. Бюджет не тронут: Pro без явного числа получает 5M, Free 300k.
create or replace function public.entitlements_plan_budget()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    budget_is_explicit boolean;
begin
    budget_is_explicit :=
        tg_op = 'UPDATE'
        and new.monthly_token_budget is distinct from old.monthly_token_budget
        and new.monthly_token_budget is not null
        and new.monthly_token_budget > 0;

    if tg_op = 'INSERT' then
        if new.plan = 'pro' then
            new.daily_lessons_limit := 6;
            new.monthly_lessons_limit := 60;
            new.daily_messages_limit := 400;
        else
            new.daily_lessons_limit := 1;
            new.monthly_lessons_limit := 30;
            new.daily_messages_limit := 60;
        end if;
    else
        -- ARCHITECT: «не задано в этом апдейте» значит «не отличается от старого»: тогда лимит следует плану,
        -- а явно переданное значение остаётся как есть (как у бюджета).
        if new.daily_lessons_limit is not distinct from old.daily_lessons_limit then
            new.daily_lessons_limit := case new.plan when 'pro' then 6 else 1 end;
        end if;
        if new.monthly_lessons_limit is not distinct from old.monthly_lessons_limit then
            new.monthly_lessons_limit := case new.plan when 'pro' then 60 else 30 end;
        end if;
        if new.daily_messages_limit is not distinct from old.daily_messages_limit then
            new.daily_messages_limit := case new.plan when 'pro' then 400 else 60 end;
        end if;
    end if;

    if budget_is_explicit then
        return new;
    end if;

    if tg_op = 'INSERT' then
        if new.plan = 'pro' then
            -- Дефолт колонки 300000 — это «бюджет не задан»: Pro без явного числа получает 5M.
            if new.monthly_token_budget is null
                or new.monthly_token_budget <= 0
                or new.monthly_token_budget = 300000 then
                new.monthly_token_budget := 5000000;
            end if;
        elsif new.monthly_token_budget is null or new.monthly_token_budget <= 0 then
            new.monthly_token_budget := 300000;
        end if;

        return new;
    end if;

    -- UPDATE OF plan без явного бюджета: бюджет следует плану, поэтому free->pro и pro->free меняют его.
    new.monthly_token_budget := case new.plan when 'pro' then 5000000 else 300000 end;

    return new;
end;
$$;

drop trigger if exists entitlements_plan_budget on public.entitlements;

create trigger entitlements_plan_budget
    before insert or update of plan on public.entitlements
    for each row
    execute function public.entitlements_plan_budget();

-- ARCHITECT: триггерная функция не RPC: прямой вызов из PostgREST закрыт, как у остальных служебных функций.
revoke execute on function public.entitlements_plan_budget() from public, anon, authenticated;


-- ARCHITECT: месячный кап урока — честный счёт начатых уроков за календарный месяц (lessons.started_at), а не
-- отдельный счётчик: квота не расходится с фактически начатыми занятиями. Проверка до вставки строки lessons,
-- поэтому урок без резерва не создаётся. Дневная ветка и конверт не изменены (quota.test.ts).
create or replace function public.reserve_lesson(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_entitlements public.entitlements;
    v_counter public.usage_counters;
    v_month_lessons integer;
begin
    v_entitlements := public.get_or_create_entitlements(p_user_id);

    if v_entitlements.daily_lessons_limit <= 0 then
        raise exception 'QUOTA_EXHAUSTED:lessons:daily' using errcode = 'P0001';
    end if;

    select count(*) into v_month_lessons
    from public.lessons l
    join public.sessions s on s.id = l.session_id
    where s.user_id = p_user_id
      and l.started_at >= date_trunc('month', now());

    if v_month_lessons >= v_entitlements.monthly_lessons_limit then
        raise exception 'QUOTA_EXHAUSTED:lessons:month' using errcode = 'P0001';
    end if;

    select * into v_counter
    from public.usage_counters u
    where u.user_id = p_user_id and u.date = current_date
    for update;

    if not found then
        insert into public.usage_counters (user_id, lessons_used)
        values (p_user_id, 1)
        returning * into v_counter;

        return jsonb_build_object(
            'lessons_remaining', v_entitlements.daily_lessons_limit - 1,
            'messages_remaining', v_entitlements.daily_messages_limit
        );
    end if;

    if v_counter.lessons_used >= v_entitlements.daily_lessons_limit then
        raise exception 'QUOTA_EXHAUSTED:lessons:daily' using errcode = 'P0001';
    end if;

    update public.usage_counters
    set lessons_used = v_counter.lessons_used + 1
    where id = v_counter.id
    returning * into v_counter;

    return jsonb_build_object(
        'lessons_remaining', v_entitlements.daily_lessons_limit - v_counter.lessons_used,
        'messages_remaining', v_entitlements.daily_messages_limit - v_counter.messages_used
    );
end;
$$;

-- ARCHITECT: RPC квоты вызывает только серверный сервисный клиент: пользователь с валидным токеном не должен
-- расходовать квоту напрямую через PostgREST. Права после replace сохраняются, но фиксируем их явно.
revoke all on function public.reserve_lesson(uuid) from public, anon, authenticated;
grant execute on function public.reserve_lesson(uuid) to service_role;
