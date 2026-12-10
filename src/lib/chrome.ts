// ARCHITECT: один матовый near-black fill для всего хрома; blur на chrome убран, чтобы палитра не
// дрейфовала от подложки. Радиусы — одна схема на тип: остров и полоса.

/** Матовая поверхность хрома: граница волосяная, заливка — near-black вне палитры подложки. */
export const CHROME_SURFACE = "border border-white/5 bg-[#0b0b0d]";

/** Радиусы хрома: остров сайдбара и полоса (шапка сцены, мобильная шапка). */
export const CHROME_RADIUS = { island: "rounded-3xl", strip: "rounded-2xl" } as const;
