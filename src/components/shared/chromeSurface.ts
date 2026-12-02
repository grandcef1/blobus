// ARCHITECT: стекло только для chrome (исключение §3.5): почти чёрная заливка поверх фона,
// blur 12px; без backdrop-filter — матовый #0d0d0d. Радиусы: панель 24, бар 16 — одна схема на тип.
export const CHROME_GLASS =
    "border border-white/5 bg-[#0d0d0d] supports-[backdrop-filter]:bg-white/[0.04] supports-[backdrop-filter]:backdrop-blur-md";
export const CHROME_PANEL_RADIUS = "rounded-3xl";
export const CHROME_BAR_RADIUS = "rounded-2xl";
export const CHROME_INSET_PX = 8;

// ARCHITECT: каркас панели раздела — та же высота, что у острова сайдбара (100dvh − 16px): mt-2 + h + mb-2 =
// 100dvh, поэтому страница не растёт и второй полосы прокрутки не появляется — содержимое листается внутри
// панели. Шкала скролла скрыта (firefox: scrollbar-width, webkit: ::-webkit-scrollbar): панель — часть хрома.
// Мобайл: топбар в потоке 64px + (100dvh-72) + mb-2 = 100dvh; острова там нет, поэтому высота по контенту.
// mx-2 + 8px зазор острова = 16px между островом и панелью.
// ARCHITECT: вертикальный отступ панели делают не padding, а краевые ленты ::before/::after: их заливка равна
// фону панели, поэтому в покое они не видны, а при прокрутке липнут к кромке и работают полосой затухания —
// уходящий под кромку контент слегка затемняется и размывается (mask гасит и то, и другое к середине панели).
// §3.5 разрешает chrome-панели сдержанный blur: здесь он 3px и только в краевой ленте.
export const CHROME_SECTION_FRAME =
    "mx-2 mb-2 min-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mt-2 md:h-[calc(100dvh-1rem)] md:min-h-0 md:px-6 " +
    "before:pointer-events-none before:sticky before:top-0 before:z-10 before:block before:h-4 before:bg-gradient-to-b before:from-[#0d0d0d] before:to-transparent before:backdrop-blur-[3px] before:content-[''] before:[mask-image:linear-gradient(to_bottom,black,transparent)] " +
    "after:pointer-events-none after:sticky after:bottom-0 after:z-10 after:block after:h-4 after:bg-gradient-to-t after:from-[#0d0d0d] after:to-transparent after:backdrop-blur-[3px] after:content-[''] after:[mask-image:linear-gradient(to_top,black,transparent)] " +
    "md:before:h-6 md:after:h-6";
