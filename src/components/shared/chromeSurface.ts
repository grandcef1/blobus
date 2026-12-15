// ARCHITECT: стекло только для chrome (исключение §3.5): почти чёрная заливка поверх фона,
// blur 12px; без backdrop-filter — матовый #0d0d0d. Радиусы: панель 24, бар 16 — одна схема на тип.
export const CHROME_GLASS =
    "border border-white/5 bg-[#0d0d0d] supports-[backdrop-filter]:bg-white/[0.04] supports-[backdrop-filter]:backdrop-blur-md";
export const CHROME_PANEL_RADIUS = "rounded-3xl";
export const CHROME_BAR_RADIUS = "rounded-2xl";
export const CHROME_INSET_PX = 8;

export const CHROME_SECTION_FRAME =
    "relative isolate m-2 h-[calc(100dvh-5rem)] min-h-0 overflow-hidden md:h-[calc(100dvh-1rem)]";
