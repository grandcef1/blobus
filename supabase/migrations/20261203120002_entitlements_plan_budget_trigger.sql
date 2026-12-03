-- ARCHITECT: бюджет плана — производное от plan, а не значение, которое каждый вызывающий обязан помнить.
-- Триггер синхронизирует entitlements.monthly_token_budget при вставке и смене плана: Pro получает 5M, Free 300k.
-- Явный положительный бюджет, переданный в insert/update, сохраняется: ручная настройка не перетирается.
-- Повторный прогон идемпотентен: функция и триггер создаются с replace/drop if exists, RLS не меняется.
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