// ARCHITECT: один матовый near-black fill для всего хрома; blur на chrome убран, чтобы палитра не
// дрейфовала от подложки. Радиусы — одна схема на тип: остров и полоса.

/** Матовая поверхность хрома: граница волосяная, заливка — near-black вне палитры подложки. */
export const CHROME_SURFACE = "border border-white/5 bg-[#0b0b0d]";

/** Радиусы хрома: остров сайдбара, полоса (шапка сцены, мобильная шапка) и её соединение с островом. */
export const CHROME_RADIUS = {
    island: "rounded-3xl",
    strip: "rounded-2xl",
    // ARCHITECT: полоса, соединённая с островом на desktop: верхние углы — как у острова (24), нижние — как у
    // полосы (16). Класс только под md: на mobile полоса стоит внутри контента и держит CHROME_RADIUS.strip.
    stripConnected: "md:rounded-t-3xl md:rounded-b-2xl",
} as const;
