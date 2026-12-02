// ARCHITECT: стекло только для chrome (исключение §3.5): почти чёрная заливка поверх фона,
// blur 12px; без backdrop-filter — матовый #0d0d0d. Радиусы: панель 24, бар 16 — одна схема на тип.
export const CHROME_GLASS =
    "border border-white/5 bg-[#0d0d0d] supports-[backdrop-filter]:bg-white/[0.04] supports-[backdrop-filter]:backdrop-blur-md";
export const CHROME_PANEL_RADIUS = "rounded-3xl";
export const CHROME_BAR_RADIUS = "rounded-2xl";
export const CHROME_INSET_PX = 8;

// ARCHITECT: каркас панели раздела. Десктоп: mt-2 + (100dvh-16) + mb-2 = 100dvh — вертикаль рельсы.
// Мобайл: топбар в потоке 64px + (100dvh-72) + mb-2 = 100dvh; верхние 8px даёт mb-2 топбара.
// mx-2 + 8px лейна = 16px между рельсой и панелью.
export const CHROME_SECTION_FRAME =
    "mx-2 mb-2 min-h-[calc(100dvh-4.5rem)] p-4 md:mt-2 md:min-h-[calc(100dvh-1rem)] md:p-6";
