// ARCHITECT: единственный источник цен и лимитов планов для интерфейса: лендинг и страница «Подписка»
// читают одни и те же числа, поэтому тарифы не расходятся. Тексты остаются в словарях — здесь только данные,
// а keys указывают, какие строки показывать. Серверный источник правды — server/billing.ts (PLAN_LIMITS) и
// триггер public.entitlements; здесь те же значения, потому что публичный лендинг не может читать чужую подписку.

export type PlanId = "free" | "pro";

export type PlanFeatureKey = "lessons" | "modes" | "memory" | "voice";

export interface Plan {
    readonly id: PlanId;
    /** Цена за месяц в долларах; годовая — за предоплату года. */
    readonly priceUsd: number;
    readonly yearlyPriceUsd: number;
    // ARCHITECT: лимиты квоты — числа; безлимитных тарифов нет. Значения синхронизированы с
    // server/billing.ts PLAN_LIMITS и триггером public.entitlements (миграция 20261209120000_plan_lesson_quotas):
    // free — 1 урок в день, 30 в месяц, 60 сообщений в день; pro — 6 уроков в день, 60 в месяц, 400 сообщений.
    /** Лимит сообщений в день. */
    readonly messagesLimit: number;
    /** Лимит уроков в день. */
    readonly lessonsLimit: number;
    /** Лимит уроков в месяц: вторая грань квоты урока, отдельно от дневной. */
    readonly monthlyLessonsLimit: number;
    /** Возможности тарифа: порядок и состав для таблицы сравнения и карточки подписки. */
    readonly featureKeys: readonly PlanFeatureKey[];
    readonly highlighted: boolean;
}

export const PLANS: Readonly<Record<PlanId, Plan>> = {
    free: {
        id: "free",
        priceUsd: 0,
        yearlyPriceUsd: 0,
        messagesLimit: 60,
        lessonsLimit: 1,
        monthlyLessonsLimit: 30,
        featureKeys: ["lessons", "modes", "memory"],
        highlighted: false,
    },
    pro: {
        id: "pro",
        // ARCHITECT: маркетинговая цена Pro — 6.99 usd в месяц; годовая сохраняет прежнюю скидку (29/3 от 3 usd),
        // поэтому пересчитана от новой цены и округлена до двух знаков: 6.99 * 29 / 3 = 67.57.
        priceUsd: 6.99,
        yearlyPriceUsd: 67.57,
        messagesLimit: 400,
        lessonsLimit: 6,
        monthlyLessonsLimit: 60,
        featureKeys: ["lessons", "modes", "memory", "voice"],
        highlighted: true,
    },
};

export const PLAN_ORDER: readonly PlanId[] = ["free", "pro"];
