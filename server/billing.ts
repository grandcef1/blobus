// ARCHITECT: единственный серверный источник правды по лимитам и цене плана: клиент их не присылает и не
// подтверждает (§16.2). Значения синхронизированы с триггером провижининга public.entitlements
// (миграция 20261209120000_plan_lesson_quotas): free — 1 урок в день, 30 в месяц, 60 сообщений в день;
// pro — 6 уроков в день, 60 в месяц, 400 сообщений в день. Токенный бюджет плана здесь не живёт: это
// внутренний предохранитель public.entitlements.monthly_token_budget, а не пользовательская квота.
export const PLAN_LIMITS = {
    free: { dailyLessons: 1, monthlyLessons: 30, dailyMessages: 60, priceCents: 0 },
    pro: { dailyLessons: 6, monthlyLessons: 60, dailyMessages: 400, priceCents: 699 },
} as const;

export type PlanId = keyof typeof PLAN_LIMITS;

/** Цена Pro для интерфейса: строка без валюты — символ и разделители делает i18n/Intl на клиенте. */
export const PRICE_PRO_FORMATTED = "6.99";
