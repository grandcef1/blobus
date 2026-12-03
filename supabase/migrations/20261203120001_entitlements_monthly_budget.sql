-- ARCHITECT: месячный бюджет токенов живёт в entitlements рядом с дневными лимитами: план назначает сервер,
-- поэтому бюджет читается из строки пользователя, а не из константы. Колонка additive с дефолтом free-плана,
-- существующие строки не теряют данных, а Pro получает свой бюджет по колонке plan.
alter table public.entitlements
    add column if not exists monthly_token_budget integer not null default 300000
        check (monthly_token_budget >= 0);

update public.entitlements
set monthly_token_budget = 5000000
where plan = 'pro';