// ARCHITECT: поверхности мастера настройки — матовые, в чёрной палитре лендинга. Glass в мастере
// не применяется (исключение §3.5 сюда не входит). Отдельный модуль от src/lib/surfaces.ts: те
// токены общие для всего приложения (чат, help, /app, скелетон логина), и их вид менять нельзя, —
// поэтому у мастера собственный источник поверхностей.

/** Тело карточки шага: поверхность карточки лендинга — матовая, border-white/5, без blur. */
export const WIZARD_CARD = "border border-white/5 bg-white/[0.03]";

/** Радиус карточки шага — как у карточек лендинга. */
export const WIZARD_CARD_RADIUS = "rounded-2xl";

/** Поле ввода: матовое, тёмное; 16px не зумит iOS; focus усиливает границу и кольцо. */
export const WIZARD_INPUT =
    "w-full rounded-xl border border-white/10 bg-[#0d0d0d] px-4 py-3 text-base text-[#f0f0f5] transition-colors placeholder:text-[#f0f0f5]/25 focus:border-white/25 focus:outline-none focus:ring-2";

/** Secondary-кнопка мастера: ghost с тонкой границей лендинга, hover как у прежней ghost. */
export const WIZARD_SECONDARY_BUTTON =
    "flex min-h-11 items-center gap-2 rounded-full border border-white/10 px-4 text-sm text-[#f0f0f5]/50 transition-colors hover:bg-white/5 hover:text-[#f0f0f5]";
