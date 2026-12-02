// ARCHITECT: поверхности мастера настройки — чёрная палитра лендинга. Blur допустим только у тела
// карточки шага (исключение §3.5): почти чёрная заливка + backdrop-blur, чтобы линии купола и туман
// за карточкой не просвечивали. Отдельный модуль от src/lib/surfaces.ts: те токены общие для всего
// приложения (чат, help, /app, скелетон логина), и их вид менять нельзя.

// ARCHITECT: без backdrop-filter — матовый #0d0d0d (fallback); с ним — black/60 + blur 12px.
export const WIZARD_CARD =
    "border border-white/5 bg-[#0d0d0d] supports-[backdrop-filter]:bg-black/60 supports-[backdrop-filter]:backdrop-blur-md";

/** Радиус карточки шага. */
export const WIZARD_CARD_RADIUS = "rounded-2xl";

/** Радиус карточки шага входа — единственная панель с крупным радиусом (24px). */
export const WIZARD_AUTH_CARD_RADIUS = "rounded-3xl";

/** Поле ввода: матовое, тёмное; 16px не зумит iOS; focus усиливает границу и кольцо. */
export const WIZARD_INPUT =
    "w-full rounded-xl border border-white/10 bg-[#0d0d0d] px-4 py-3 text-base text-[#f0f0f5] transition-colors placeholder:text-[#f0f0f5]/25 focus:border-white/25 focus:outline-none focus:ring-2";

/** Secondary-кнопка мастера: ghost с тонкой границей лендинга, hover как у прежней ghost. */
export const WIZARD_SECONDARY_BUTTON =
    "flex min-h-11 items-center gap-2 rounded-full border border-white/10 px-4 text-sm text-[#f0f0f5]/50 transition-colors hover:bg-white/5 hover:text-[#f0f0f5]";
