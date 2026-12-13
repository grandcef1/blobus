// ARCHITECT: контент урока — один каталог: сцены-сиды, твисты, рамки предложений и значения целевых слов.
// Выбирает их движок (server/chat/lessonState.ts), а не модель: урок воспроизводим, а карточка слова и
// словарь берут значение из одного места (§16.8, §5.4).

import type { Quiz } from "./contract.ts";
import type { LessonMode, PlanLocale } from "./lessonPlan.ts";

/** Контекст, который сцена разрешает сама: без её слова модель об утре, выходных и семье не говорит. */
export const CONTEXT_TAGS = ["morning", "weekend", "family"] as const;

export type ContextTag = (typeof CONTEXT_TAGS)[number];

/** Сцена-сид урока: место действия, которое задаёт обстановку всех ходов. */
export interface SeedScene {
    readonly id: string;
    /** Обстановка для промпта: строку читает только модель, ученику она не показывается. */
    readonly setting: string;
    readonly allows: readonly ContextTag[];
}

/** Двадцать сцен: сцена последних пяти уроков исключается, поэтому запаса хватает на неделю занятий. */
export const SEED_SCENES: readonly SeedScene[] = [
    {
        id: "airport",
        setting: "аэропорт: стойка регистрации, задержанный рейс, разговор у выхода",
        allows: [],
    },
    {
        id: "call-centre",
        setting: "колл-центр: жалоба клиента и оператор, который ищет решение",
        allows: [],
    },
    {
        id: "rush-cafe",
        setting: "кафе в час пик: очередь, свободный столик, заказ на бегу",
        allows: [],
    },
    {
        id: "stadium",
        setting: "стадион: последняя минута матча и разговор на трибуне",
        allows: ["weekend"],
    },
    {
        id: "moving-day",
        setting: "переезд: коробки и первый день в новой квартире",
        allows: ["family"],
    },
    {
        id: "space-station",
        setting: "космическая станция: смена экипажа и переговоры с центром",
        allows: [],
    },
    { id: "museum", setting: "музей: зал с одним экспонатом, который все обходят", allows: [] },
    { id: "cooking-show", setting: "кулинарное шоу: минута до подачи блюда судьям", allows: [] },
    { id: "tail-job", setting: "слежка: две машины, один перекрёсток и рация", allows: [] },
    {
        id: "zoo-webcam",
        setting: "вебкамера в зоопарке: дежурный у экрана и странное поведение животного",
        allows: [],
    },
    {
        id: "festival",
        setting: "фестиваль: сцена, организатор и опоздавший музыкант",
        allows: ["weekend"],
    },
    {
        id: "broken-call",
        setting: "видеозвонок со сбоем: звук пропадает, приходится переспрашивать",
        allows: [],
    },
    {
        id: "film-set",
        setting: "съёмочная площадка: дубль, свет и реплика, которую не слышно",
        allows: [],
    },
    {
        id: "holiday-post",
        setting: "почта в праздники: очередь за посылкой и подменный курьер",
        allows: ["family"],
    },
    {
        id: "mountain-hut",
        setting: "горная хижина: туман, карта и незнакомый попутчик",
        allows: [],
    },
    { id: "newsroom", setting: "редакция: материал сдают через двадцать минут", allows: [] },
    { id: "warehouse", setting: "склад: накладная, недостающая коробка и кладовщик", allows: [] },
    {
        id: "dance-school",
        setting: "школа танцев: первое занятие и партнёр, который не помнит шагов",
        allows: [],
    },
    {
        id: "beach-patrol",
        setting: "пляжный патруль: утренняя сводка и найденная сумка",
        allows: ["morning"],
    },
    {
        id: "night-shift",
        setting: "ночная смена: пустой офис, незнакомый звук и дежурный",
        allows: [],
    },
];

/** Твист: сцена меняется после шестого хода, чтобы урок не шёл по прямой. */
export const TWISTS: readonly string[] = [
    "внезапно пропадает связь, и всё приходится переспросить",
    "главный герой сцены оказывается не тем, за кого себя выдавал",
    "появляется второй участник со своей версией событий",
    "находится старая записка, которая меняет причину разговора",
    "оказывается, что все ждали совсем другого человека",
    "одно слово из начала сцены понимают неверно, и это всё объясняет",
    "сцена меняется на противоположную по настроению: спокойную",
    "время поджимает, и решение нужно принять одной фразой",
];

// ARCHITECT: рамок шесть, а ход берёт следующую по кругу: внутри трёх ходов подряд рамка не повторится
// (длина круга больше трёх), поэтому «рамка не повторяется три хода» держится без хранения истории рамок.
/** Рамка предложения: с неё начинается практика, ученик говорит по образцу. */
export const SENTENCE_FRAMES: readonly string[] = [
    "I usually ___.",
    "Yesterday I ___.",
    "If I had time, I would ___.",
    "There is ___ near my home.",
    "Before I left, I ___.",
    "The last time I ___ was ___.",
];

// ARCHITECT: рамки открытой задачи по режиму урока: вопрос собеседования, разговорный, грамматический пропуск и
// общий английский — сервер выбирает задание по режиму занятия, поэтому режимы не смешиваются (§ ТЗ-9).
/** Рамки открытой задачи по режимам урока: шесть рамок на режим. */
export const MODE_FRAMES: Record<
    "interview" | "speaking" | "grammar" | "general",
    readonly { readonly en: string; readonly ru: string; readonly es: string }[]
> = {
    interview: [
        {
            en: "Tell me about a time you ___.",
            ru: "Расскажите о случае, когда вы ___.",
            es: "Cuéntame una vez que ___.",
        },
        {
            en: "What would you do if ___?",
            ru: "Что бы вы сделали, если ___?",
            es: "¿Qué harías si ___?",
        },
        {
            en: "Why did you choose ___?",
            ru: "Почему вы выбрали ___?",
            es: "¿Por qué elegiste ___?",
        },
        {
            en: "How do you handle ___?",
            ru: "Как вы справляетесь с ___?",
            es: "¿Cómo manejas ___?",
        },
        {
            en: "Describe your role in ___.",
            ru: "Опишите вашу роль в ___.",
            es: "Describe tu papel en ___.",
        },
        {
            en: "What did you learn from ___?",
            ru: "Чему вы научились на ___?",
            es: "¿Qué aprendiste de ___?",
        },
    ],
    speaking: [
        {
            en: "What do you usually do on ___?",
            ru: "Что вы обычно делаете в ___?",
            es: "¿Qué sueles hacer en ___?",
        },
        {
            en: "Tell me about your last ___.",
            ru: "Расскажите о вашем последнем ___.",
            es: "Cuéntame tu último ___.",
        },
        { en: "How was your ___?", ru: "Как прошёл ваш ___?", es: "¿Qué tal tu ___?" },
        {
            en: "What do you like about ___?",
            ru: "Что вам нравится в ___?",
            es: "¿Qué te gusta de ___?",
        },
        { en: "Who do you ___ with?", ru: "С кем вы ___?", es: "¿Con quién ___?" },
        {
            en: "When did you last ___?",
            ru: "Когда вы в последний раз ___?",
            es: "¿Cuándo fue la última vez que ___?",
        },
    ],
    grammar: [
        {
            en: "She ___ to work every day.",
            ru: "Она ___ на работу каждый день.",
            es: "Ella ___ al trabajo cada día.",
        },
        {
            en: "Yesterday we ___ at home.",
            ru: "Вчера мы ___ дома.",
            es: "Ayer nosotros ___ en casa.",
        },
        {
            en: "There ___ a bank near here.",
            ru: "Рядом здесь ___ банк.",
            es: "___ un banco cerca de aquí.",
        },
        { en: "I have not ___ yet.", ru: "Я ещё не ___.", es: "Todavía no ___." },
        {
            en: "He is ___ than his brother.",
            ru: "Он ___, чем его брат.",
            es: "Él es ___ que su hermano.",
        },
        {
            en: "If it rains, we ___ inside.",
            ru: "Если пойдёт дождь, мы ___ внутри.",
            es: "Si llueve, nosotros ___ dentro.",
        },
    ],
    general: [
        {
            en: "I usually ___ in the morning.",
            ru: "Обычно я ___ утром.",
            es: "Suelo ___ por la mañana.",
        },
        {
            en: "There is ___ near my home.",
            ru: "Рядом с моим домом есть ___.",
            es: "Hay ___ cerca de mi casa.",
        },
        {
            en: "Last weekend I ___.",
            ru: "В прошлые выходные я ___.",
            es: "El fin de semana pasado ___.",
        },
        {
            en: "My favourite ___ is ___.",
            ru: "Мой любимый ___ — это ___.",
            es: "Mi ___ favorito es ___.",
        },
        {
            en: "I want to ___ this year.",
            ru: "В этом году я хочу ___.",
            es: "Quiero ___ este año.",
        },
        {
            en: "We went to ___ together.",
            ru: "Мы ходили в ___ вместе.",
            es: "Fuimos a ___ juntos.",
        },
    ],
};

/** Тип активности хода: вопрос выбора, пропуск, порядок слов или собственное предложение ученика. */
export const ACTIVITY_TYPES = ["choice", "gap-fill", "word-order", "sentence"] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Значение целевого слова на языке объяснений и пример английской речи: их показывают карточка и словарь. */
export interface WordEntry {
    readonly ru: string;
    readonly en: string;
    readonly es: string;
    readonly example: string;
}

// ARCHITECT: ключи совпадают с BAND_WORDS из lessonPlan.ts: список слов урока остаётся один, а здесь только
// значение и пример — расхождение видно тесту каталога (§5.4).
export const WORD_BANK: Record<string, WordEntry> = {
    breakfast: {
        ru: "завтрак",
        en: "the first meal of the day",
        es: "desayuno",
        example: "I skip breakfast when I am late.",
    },
    weekend: {
        ru: "выходные",
        en: "Saturday and Sunday",
        es: "fin de semana",
        example: "We plan the weekend on Friday evening.",
    },
    neighbour: {
        ru: "сосед",
        en: "someone who lives next door",
        es: "vecino",
        example: "My neighbour waters my plants.",
    },
    tired: {
        ru: "уставший",
        en: "needing rest",
        es: "cansado",
        example: "I am tired after the night shift.",
    },
    shopping: {
        ru: "покупки",
        en: "buying things in shops",
        es: "compras",
        example: "Shopping takes me an hour on Saturday.",
    },
    deadline: {
        ru: "срок",
        en: "the time by which work must be done",
        es: "fecha límite",
        example: "The deadline is Friday at noon.",
    },
    improve: {
        ru: "улучшать",
        en: "to make better",
        es: "mejorar",
        example: "I want to improve my pronunciation.",
    },
    decision: {
        ru: "решение",
        en: "a choice you make",
        es: "decisión",
        example: "It was a hard decision to make.",
    },
    reliable: {
        ru: "надёжный",
        en: "someone you can trust",
        es: "fiable",
        example: "So far the plan looks reliable.",
    },
    opportunity: {
        ru: "возможность",
        en: "a chance to do something",
        es: "oportunidad",
        example: "This is a good opportunity to practise.",
    },
    "trade-off": {
        ru: "компромисс",
        en: "giving up one thing to get another",
        es: "compromiso",
        example: "Every trade-off costs something.",
    },
    assumption: {
        ru: "допущение",
        en: "something taken as true without proof",
        es: "suposición",
        example: "That assumption needs a test.",
    },
    leverage: {
        ru: "рычаг",
        en: "power you can use to get results",
        es: "apalancamiento",
        example: "She used the deadline as leverage.",
    },
    nuance: {
        ru: "нюанс",
        en: "a small difference that matters",
        es: "matiz",
        example: "The nuance changes the whole answer.",
    },
    constraint: {
        ru: "ограничение",
        en: "a limit you must work within",
        es: "restricción",
        example: "Time is the main constraint here.",
    },
    laundry: {
        ru: "стирка",
        en: "clothes that need washing",
        es: "colada",
        example: "I do the laundry on Sunday.",
    },
    grocery: {
        ru: "продукты",
        en: "food you buy in a shop",
        es: "comestibles",
        example: "The grocery list is on the fridge.",
    },
    commute: {
        ru: "дорога на работу",
        en: "the trip to work and back",
        es: "trayecto al trabajo",
        example: "My commute takes forty minutes.",
    },
    hobby: {
        ru: "хобби",
        en: "something you enjoy in free time",
        es: "afición",
        example: "Reading is my main hobby.",
    },
    chore: {
        ru: "домашнее дело",
        en: "a small regular house task",
        es: "tarea doméstica",
        example: "Every chore takes ten minutes.",
    },
    insight: {
        ru: "понимание",
        en: "a clear understanding of something",
        es: "perspectiva",
        example: "The report gave me real insight.",
    },
    budget: {
        ru: "бюджет",
        en: "the money you plan to spend",
        es: "presupuesto",
        example: "We set the budget on Monday.",
    },
    concern: {
        ru: "опасение",
        en: "a worry about something",
        es: "preocupación",
        example: "That concern is worth checking.",
    },
    approach: {
        ru: "подход",
        en: "the way you deal with something",
        es: "enfoque",
        example: "Her approach saves a lot of time.",
    },
    handle: {
        ru: "справляться",
        en: "to deal with something",
        es: "manejar",
        example: "I can handle two tasks at once.",
    },
    inference: {
        ru: "вывод",
        en: "a conclusion from evidence",
        es: "inferencia",
        example: "That inference is too quick.",
    },
    threshold: {
        ru: "порог",
        en: "the point where something changes",
        es: "umbral",
        example: "We crossed the risk threshold.",
    },
    caveat: {
        ru: "оговорка",
        en: "a warning that limits a claim",
        es: "advertencia",
        example: "One caveat changes the result.",
    },
    robustness: {
        ru: "устойчивость",
        en: "the ability to keep working",
        es: "robustez",
        example: "Robustness matters more than speed.",
    },
    ambiguity: {
        ru: "неоднозначность",
        en: "the state of being unclear",
        es: "ambigüedad",
        example: "The ambiguity slowed the team down.",
    },
};

/** Сцена по id: неизвестный id (старая строка) ведёт себя как первая сцена каталога. */
export function sceneById(id: string): SeedScene {
    return SEED_SCENES.find((scene) => scene.id === id) ?? (SEED_SCENES[0] as SeedScene);
}

/** Позиция сцены в каталоге: по ней двигаются твист и рамка предложения. */
export function seedPosition(id: string): number {
    const at = SEED_SCENES.findIndex((scene) => scene.id === id);

    return at < 0 ? 0 : at;
}

// ARCHITECT: обстановка сцены — часть карточки знакомства, поэтому у en/es есть свой перевод. Русский каталог
// остаётся источником для ru; неизвестная локаль ведёт себя как ru, а непустая строка не теряется (§ ТЗ-5).
const SCENE_I18N: Record<string, { readonly en: string; readonly es: string }> = {
    airport: {
        en: "airport: check-in desk, a delayed flight, a talk by the gate",
        es: "aeropuerto: mostrador de facturación, vuelo retrasado, charla junto a la puerta",
    },
    "call-centre": {
        en: "call centre: a customer complaint and an agent looking for a solution",
        es: "centro de llamadas: queja de un cliente y un agente buscando solución",
    },
    "rush-cafe": {
        en: "café at rush hour: a queue, a free table, an order on the go",
        es: "café en hora punta: cola, mesa libre, pedido para llevar",
    },
    stadium: {
        en: "stadium: the last minute of the match and a talk on the stand",
        es: "estadio: último minuto del partido y charla en la grada",
    },
    "moving-day": {
        en: "moving day: boxes and the first day in a new flat",
        es: "mudanza: cajas y primer día en un piso nuevo",
    },
    "space-station": {
        en: "space station: a crew change and talks with mission control",
        es: "estación espacial: cambio de tripulación y contacto con el control",
    },
    museum: {
        en: "museum: a hall with one exhibit everyone walks past",
        es: "museo: sala con una pieza que todos evitan",
    },
    "cooking-show": {
        en: "cooking show: one minute before the dish goes to the judges",
        es: "concurso de cocina: un minuto antes de servir a los jueces",
    },
    "tail-job": {
        en: "surveillance: two cars, one crossroads and a radio",
        es: "seguimiento: dos coches, un cruce y una radio",
    },
    "zoo-webcam": {
        en: "zoo webcam: a keeper at the screen and an animal behaving strangely",
        es: "cámara del zoo: cuidador ante la pantalla y un animal que actúa raro",
    },
    festival: {
        en: "festival: the stage, an organiser and a musician running late",
        es: "festival: escenario, organizador y músico con retraso",
    },
    "broken-call": {
        en: "video call with a glitch: the sound drops and you have to ask again",
        es: "videollamada con fallos: se corta el sonido y hay que repetir",
    },
    "film-set": {
        en: "film set: a take, the light and a line nobody hears",
        es: "rodaje: toma, luz y una frase que nadie oye",
    },
    "holiday-post": {
        en: "post office in the holidays: a queue for a parcel and a relief courier",
        es: "oficina de correos en fiestas: cola por un paquete y un mensajero de refuerzo",
    },
    "mountain-hut": {
        en: "mountain hut: fog, a map and an unfamiliar companion",
        es: "refugio de montaña: niebla, mapa y un compañero desconocido",
    },
    newsroom: {
        en: "newsroom: a story is due in twenty minutes",
        es: "redacción: una noticia se entrega en veinte minutos",
    },
    warehouse: {
        en: "warehouse: an invoice, a missing box and a storekeeper",
        es: "almacén: albarán, caja que falta y un almacenista",
    },
    "dance-school": {
        en: "dance school: a first class and a partner who forgets the steps",
        es: "escuela de baile: primera clase y una pareja que olvida los pasos",
    },
    "beach-patrol": {
        en: "beach patrol: the morning report and a found bag",
        es: "patrulla de playa: informe matutino y una bolsa encontrada",
    },
    "night-shift": {
        en: "night shift: an empty office, a strange sound and a duty officer",
        es: "turno de noche: oficina vacía, un ruido extraño y el responsable",
    },
};

/** Обстановка сцены на языке интерфейса: ru — каталог, en/es — перевод, неизвестная локаль — ru. */
export function sceneSetting(seed: string, locale: PlanLocale): string {
    if (locale === "en") return SCENE_I18N[seed]?.en ?? sceneById(seed).setting;
    if (locale === "es") return SCENE_I18N[seed]?.es ?? sceneById(seed).setting;

    return sceneById(seed).setting;
}

/** Сцена по индексу с исключением последних уроков: пропущенная сцена сдвигает выбор, а не отменяет его. */
export function pickSeed(index: number, exclude: readonly string[]): SeedScene {
    const offset = Math.abs(Math.trunc(index)) % SEED_SCENES.length;

    for (let step = 0; step < SEED_SCENES.length; step += 1) {
        const scene = SEED_SCENES[(offset + step) % SEED_SCENES.length];

        if (scene !== undefined && !exclude.includes(scene.id)) return scene;
    }

    // ARCHITECT: все двадцать сцен исключены (аномалия данных): урок берёт первую, а не остаётся без сцены.
    return SEED_SCENES[0] as SeedScene;
}

/** Твист сцены: null до седьмого хода — раньше сцена не меняется. */
export function twistFor(index: number, turnIndex: number): string | null {
    if (turnIndex < 7) return null;

    return TWISTS[Math.abs(Math.trunc(index) + turnIndex) % TWISTS.length] ?? null;
}

/** Рамка предложения этого хода: круг длиннее трёх, поэтому подряд рамка не повторяется. */
export function frameFor(index: number, turnIndex: number): string {
    const at = Math.abs(Math.trunc(index) + turnIndex) % SENTENCE_FRAMES.length;

    return SENTENCE_FRAMES[at] ?? (SENTENCE_FRAMES[0] as string);
}

// ARCHITECT: пример ответа идёт парой к рамке и крутится тем же индексом: задание хода всегда несёт образец
// естественной фразы, а не голую инструкцию (§3).
const FRAME_EXAMPLES: readonly string[] = [
    "I usually walk to work.",
    "Yesterday I visited my friend.",
    "If I had time, I would read.",
    "There is a park near my home.",
    "Before I left, I called my sister.",
    "The last time I swam was on Friday.",
];

/** Короткий пример ответа под рамку хода: 3-8 слов, без кривых коллокаций. */
export function frameExample(index: number, turnIndex: number): string {
    const at = Math.abs(Math.trunc(index) + turnIndex) % FRAME_EXAMPLES.length;

    return FRAME_EXAMPLES[at] ?? (FRAME_EXAMPLES[0] as string);
}

/** Перевод рамки задания на язык объяснений: для английского перевода нет. */
const FRAME_TRANSLATIONS: Record<"ru" | "es", readonly string[]> = {
    ru: [
        "Обычно я хожу на работу пешком.",
        "Вчера я навестил друга.",
        "Если бы у меня было время, я бы читал.",
        "Рядом с моим домом есть парк.",
        "Перед уходом я позвонил сестре.",
        "В последний раз я плавал в пятницу.",
    ],
    es: [
        "Normalmente voy al trabajo caminando.",
        "Ayer visité a mi amigo.",
        "Si tuviera tiempo, leería.",
        "Hay un parque cerca de mi casa.",
        "Antes de irme, llamé a mi hermana.",
        "La última vez que nadé fue el viernes.",
    ],
};

/** Перевод рамки хода на ru/es; для en — null (ученик уже читает английский). */
export function frameTranslation(
    index: number,
    turnIndex: number,
    locale: PlanLocale
): string | null {
    if (locale === "en") return null;

    const at = Math.abs(Math.trunc(index) + turnIndex) % FRAME_TRANSLATIONS[locale].length;

    return FRAME_TRANSLATIONS[locale][at] ?? null;
}

/** Рамка открытой задачи хода по режиму урока: индекс крутится той же формулой, что у frameFor. */
export function modeFrameFor(mode: LessonMode, index: number, turnIndex: number): string {
    const frames = MODE_FRAMES[mode];
    const at = Math.abs(Math.trunc(index) + turnIndex) % frames.length;

    return frames[at]?.en ?? (frames[0] as { readonly en: string }).en;
}

/** Перевод рамки режима на язык объяснений: для en — null (ученик уже читает английский). */
export function modeFrameTranslation(
    mode: LessonMode,
    index: number,
    turnIndex: number,
    locale: PlanLocale
): string | null {
    if (locale === "en") return null;

    const frames = MODE_FRAMES[mode];
    const at = Math.abs(Math.trunc(index) + turnIndex) % frames.length;

    return frames[at]?.[locale] ?? null;
}

/** Значение целевого слова на языке объяснений: незнакомое слово остаётся собой, а не пустой строкой. */
export function wordMeaning(term: string, locale: PlanLocale): string {
    const entry = WORD_BANK[term];

    if (entry === undefined) return term;

    return entry[locale];
}

/** Пример английской речи с целевым словом: из него собирается и карточка, и fallback-викторина. */
export function wordExample(term: string): string {
    return WORD_BANK[term]?.example ?? `I use the word ${term} in a sentence.`;
}

/** Переводы открывающего вопроса сцены: en — сам вопрос, ru/es — перевод по языку объяснений. */
export interface SceneOpening {
    readonly en: string;
    readonly ru: string;
    readonly es: string;
}

// ARCHITECT: opening — первое задание урока, которое сервер пишет сам (ноль токенов модели): короткий
// открытый вопрос по сцене, 3-8 слов на английском. Это не викторина и не повтор за образцом.
export const SCENE_OPENINGS: Record<string, SceneOpening> = {
    airport: {
        en: "Where are you flying today?",
        ru: "Куда вы летите сегодня?",
        es: "¿A dónde viajas hoy?",
    },
    "call-centre": {
        en: "What is the problem?",
        ru: "В чём проблема?",
        es: "¿Cuál es el problema?",
    },
    "rush-cafe": {
        en: "What would you like to order?",
        ru: "Что будете заказывать?",
        es: "¿Qué te gustaría pedir?",
    },
    stadium: {
        en: "Who is winning the match?",
        ru: "Кто побеждает в матче?",
        es: "¿Quién va ganando el partido?",
    },
    "moving-day": {
        en: "Where are the boxes going?",
        ru: "Куда нести коробки?",
        es: "¿A dónde van las cajas?",
    },
    "space-station": {
        en: "Can you hear the control centre?",
        ru: "Слышно центр управления?",
        es: "¿Escuchas el centro de control?",
    },
    museum: {
        en: "Why is nobody looking at it?",
        ru: "Почему никто на это не смотрит?",
        es: "¿Por qué nadie lo mira?",
    },
    "cooking-show": {
        en: "What is missing on the plate?",
        ru: "Чего не хватает на тарелке?",
        es: "¿Qué falta en el plato?",
    },
    "tail-job": {
        en: "Which car is following us?",
        ru: "Какая машина едет за нами?",
        es: "¿Qué coche nos sigue?",
    },
    "zoo-webcam": {
        en: "What is the animal doing?",
        ru: "Что делает животное?",
        es: "¿Qué hace el animal?",
    },
    festival: {
        en: "Where is the musician now?",
        ru: "Где сейчас музыкант?",
        es: "¿Dónde está el músico ahora?",
    },
    "broken-call": {
        en: "Can you hear me now?",
        ru: "Теперь меня слышно?",
        es: "¿Me escuchas ahora?",
    },
    "film-set": {
        en: "Was that the last take?",
        ru: "Это был последний дубль?",
        es: "¿Fue la última toma?",
    },
    "holiday-post": {
        en: "Is my parcel here?",
        ru: "Моя посылка здесь?",
        es: "¿Está aquí mi paquete?",
    },
    "mountain-hut": {
        en: "Where is the path on the map?",
        ru: "Где тропа на карте?",
        es: "¿Dónde está el sendero en el mapa?",
    },
    newsroom: {
        en: "Who can write the headline?",
        ru: "Кто напишет заголовок?",
        es: "¿Quién puede escribir el titular?",
    },
    warehouse: {
        en: "Where is the missing box?",
        ru: "Где недостающая коробка?",
        es: "¿Dónde está la caja que falta?",
    },
    "dance-school": {
        en: "Do you remember the first step?",
        ru: "Ты помнишь первый шаг?",
        es: "¿Recuerdas el primer paso?",
    },
    "beach-patrol": {
        en: "What did you find this morning?",
        ru: "Что вы нашли утром?",
        es: "¿Qué encontraste esta mañana?",
    },
    "night-shift": {
        en: "What was that noise?",
        ru: "Что это был за звук?",
        es: "¿Qué fue ese ruido?",
    },
};

/** Открывающий вопрос сцены: null — сцены нет в каталоге (движок тогда берёт первую сцену). */
export function sceneOpening(id: string): SceneOpening | null {
    return SCENE_OPENINGS[id] ?? null;
}

// ARCHITECT: банк викторин слова — по два предложения на слово, каждое отлично от примера карточки
// (нормализованное сравнение). FallbackQuiz собирается из этого банка, а не из example, поэтому викторина
// никогда не повторяет пример карточки (анти-спойлер §7).
export const WORD_QUIZ_BANK: Record<string, readonly string[]> = {
    breakfast: [
        "We have breakfast at seven.",
        "Breakfast is ready on the table.",
        "She eats breakfast before work.",
    ],
    weekend: [
        "The weekend starts on Saturday.",
        "I spend the weekend with friends.",
        "Our weekend was quiet and calm.",
    ],
    neighbour: [
        "Our neighbour has a big dog.",
        "The neighbour helped us move.",
        "A new neighbour moved in next door.",
    ],
    tired: [
        "She feels tired after work.",
        "I was too tired to cook.",
        "The children were tired by evening.",
    ],
    shopping: [
        "We went shopping in the morning.",
        "Shopping is cheaper online.",
        "She does her shopping on Fridays.",
    ],
    deadline: [
        "We must meet the deadline on Friday.",
        "She missed the deadline by one day.",
        "The client moved the deadline to Monday.",
        "They agreed to extend the deadline.",
    ],
    improve: [
        "Practice helps me improve fast.",
        "He wants to improve his writing.",
        "We improve a little every week.",
    ],
    decision: [
        "She made the decision alone.",
        "The decision takes time.",
        "They postponed the decision until Monday.",
    ],
    reliable: [
        "He is a reliable friend.",
        "The car is old but reliable.",
        "We need a reliable driver.",
    ],
    opportunity: [
        "It was a great opportunity.",
        "Do not miss this opportunity.",
        "The trip gave her a new opportunity.",
    ],
    "trade-off": [
        "The trade-off was worth it.",
        "We accepted a simple trade-off.",
        "There is always a trade-off in design.",
    ],
    assumption: [
        "Your assumption is wrong.",
        "We questioned the main assumption.",
        "The plan rests on one assumption.",
    ],
    leverage: [
        "Money gives them leverage.",
        "He lost all his leverage.",
        "Good data gives us leverage.",
    ],
    nuance: [
        "I missed that nuance.",
        "This nuance matters a lot.",
        "She explained every nuance clearly.",
    ],
    constraint: [
        "The budget is a constraint.",
        "We work within one constraint.",
        "That constraint limits the design.",
    ],
    laundry: [
        "The laundry is still wet.",
        "She finished the laundry early.",
        "He folded the laundry after dinner.",
    ],
    grocery: [
        "The grocery bill went up.",
        "We shared the grocery list.",
        "She carried the grocery bag home.",
    ],
    commute: [
        "His commute ends at nine.",
        "The commute is quiet at night.",
        "We share the commute by train.",
    ],
    hobby: ["Music is a cheap hobby.", "My hobby takes one evening.", "A hobby helps you relax."],
    chore: [
        "Washing the dishes is my last chore.",
        "He forgot to do one chore.",
        "We split every chore at home.",
    ],
    insight: [
        "That insight saved the week.",
        "Her insight was correct.",
        "The talk gave us useful insight.",
    ],
    budget: [
        "The budget is almost gone.",
        "We doubled the budget.",
        "The project needs a bigger budget.",
    ],
    concern: [
        "My main concern is time.",
        "The concern faded by Friday.",
        "Her concern was easy to explain.",
    ],
    approach: [
        "Their approach worked well.",
        "This approach needs a test.",
        "We changed our approach quickly.",
    ],
    handle: [
        "She can handle the calls.",
        "I handle the reports myself.",
        "They handle complaints every day.",
    ],
    inference: [
        "The inference was too strong.",
        "His inference missed a fact.",
        "We checked the inference twice.",
    ],
    threshold: [
        "The threshold is quite low.",
        "We raised the threshold.",
        "The alert starts above that threshold.",
    ],
    caveat: [
        "He added one caveat.",
        "The caveat is easy to miss.",
        "One caveat applies to this plan.",
    ],
    robustness: [
        "Robustness comes from tests.",
        "We tested the robustness first.",
        "Robustness improves with practice.",
    ],
    ambiguity: [
        "The ambiguity caused a delay.",
        "Remove the ambiguity early.",
        "We resolved the ambiguity together.",
    ],
};

/** Банк викторин слова: у незнакомого слова банка нет — пустой список. */
export function quizBank(term: string): readonly string[] {
    return WORD_QUIZ_BANK[term] ?? [];
}

// ARCHITECT: служебные слова не становятся целевыми: это фильтр качества авто-слова (server/routes/chat.ts) и
// целевых слов урока (server/chat/roadmap.ts), а не полный стоп-лист английского (§ ТЗ-30).
/** Служебные слова: артикли, предлоги, местоимения, вспомогательные глаголы — целевыми не становятся. */
export const AUTO_WORD_STOP_LIST: ReadonlySet<string> = new Set([
    "a",
    "an",
    "the",
    "and",
    "or",
    "but",
    "if",
    "of",
    "to",
    "in",
    "on",
    "at",
    "by",
    "for",
    "with",
    "from",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "am",
    "do",
    "does",
    "did",
    "have",
    "has",
    "had",
    "will",
    "would",
    "can",
    "could",
    "should",
    "shall",
    "may",
    "might",
    "must",
    "not",
    "no",
    "yes",
    "i",
    "you",
    "he",
    "she",
    "it",
    "we",
    "they",
    "me",
    "him",
    "her",
    "us",
    "them",
    "my",
    "your",
    "his",
    "its",
    "our",
    "their",
    "this",
    "that",
    "these",
    "those",
    "there",
    "here",
    "so",
    "very",
    "just",
    "too",
    "also",
    "as",
    "than",
    "then",
    "when",
    "what",
    "which",
    "who",
    "whom",
    "how",
    "why",
    "where",
    "all",
    "any",
    "some",
    "one",
    "two",
    "more",
    "most",
    "much",
    "many",
    "get",
    "got",
    "go",
    "going",
    "went",
]);

// ARCHITECT: пропуск однозначен только для служебного слова: артикль, be-форма и вспомогательный глагол
// восстанавливаются по правилу, а знаменательное слово в пропуске угадывается наугад. Поэтому gap-fill
// допустим лишь для этого списка, иначе сервер отдаёт сборку предложения (§ ТЗ-22).
export const GAP_FILL_FUNCTION_WORDS: ReadonlySet<string> = new Set([
    "a",
    "an",
    "the",
    "am",
    "is",
    "are",
    "was",
    "were",
    "do",
    "does",
    "did",
    "have",
    "has",
    "had",
    "will",
    "would",
    "can",
    "could",
    "should",
    "must",
]);

/** Ключ банка паттернов: конкретная ошибка либо fallback по виду ошибки (§ типы правок). */
export const PATTERN_KEYS = [
    "there_is_question",
    "there_is_negative",
    "past_simple",
    "third_person_s",
    "negation_apostrophe",
    "article",
    "word_order",
    "collocation_have",
    "spelling",
    "tense",
    "form",
    "order",
    "lexis",
] as const;

export type PatternKey = (typeof PATTERN_KEYS)[number];

// ARCHITECT: банк заданий по паттерну ошибки: после ошибки сервер сам подбирает тренировку по её причине, а не берёт
// предложение модели. У каждого ключа есть выбор, пропуск и сборка, предложения 3-8 слов, верный ответ входит в
// карточку (проверяет сервер). Fallback-ключи tense/form/order/lexis совпадают с видами правок (§ конон ТЗ-10).
export const ERROR_PATTERN_BANK: Record<PatternKey, readonly Quiz[]> = {
    there_is_question: [
        {
            type: "choice",
            prompt: "Choose the right question: ___ a bank near here?",
            options: [
                { id: "a", text: "There is" },
                { id: "b", text: "Is there" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: ___ there a park here?",
            answer: "Is",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["there", "a", "is", "here", "station"],
            answer: "Is there a station here",
        },
    ],
    there_is_negative: [
        {
            type: "choice",
            prompt: "Choose the right sentence: ___ any milk in the fridge.",
            options: [
                { id: "a", text: "There isn't" },
                { id: "b", text: "There not is" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: There ___ any bread left.",
            answer: "isn't",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["a", "there", "problem", "isn't", "here"],
            answer: "There isn't a problem here",
        },
    ],
    past_simple: [
        {
            type: "choice",
            prompt: "Choose the right form: We ___ to the zoo yesterday.",
            options: [
                { id: "a", text: "go" },
                { id: "b", text: "went" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: She ___ TV last night.",
            answer: "watched",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["my", "I", "yesterday", "grandmother", "visited"],
            answer: "I visited my grandmother yesterday",
        },
    ],
    third_person_s: [
        {
            type: "choice",
            prompt: "Choose the right form: She ___ coffee every morning.",
            options: [
                { id: "a", text: "drinks" },
                { id: "b", text: "drink" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: He ___ football on Sundays.",
            answer: "plays",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["reads", "my", "often", "sister", "books"],
            answer: "My sister reads books often",
        },
    ],
    negation_apostrophe: [
        {
            type: "choice",
            prompt: "Choose the right short form: I ___ like coffee.",
            options: [
                { id: "a", text: "don't" },
                { id: "b", text: "dont" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: She ___ know the answer.",
            answer: "doesn't",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["want", "I", "go", "don't", "to"],
            answer: "I don't want to go",
        },
    ],
    article: [
        {
            type: "choice",
            prompt: "Choose the right article: I saw ___ elephant at the zoo.",
            options: [
                { id: "a", text: "a" },
                { id: "b", text: "an" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: She has ___ cat and a dog.",
            answer: "a",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["an", "bought", "yesterday", "apple", "I"],
            answer: "I bought an apple yesterday",
        },
    ],
    word_order: [
        {
            type: "choice",
            prompt: "Choose the right word order: I ___ every morning.",
            options: [
                { id: "a", text: "always drink coffee" },
                { id: "b", text: "drink always coffee" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: We ___ go to the beach on Sundays.",
            answer: "usually",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["eats", "she", "meat", "never"],
            answer: "She never eats meat",
        },
    ],
    collocation_have: [
        {
            type: "choice",
            prompt: "Choose the right verb: I ___ breakfast at seven.",
            options: [
                { id: "a", text: "do" },
                { id: "b", text: "have" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: They ___ lunch at noon.",
            answer: "have",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["at", "we", "eight", "dinner", "have"],
            answer: "We have dinner at eight",
        },
    ],
    spelling: [
        {
            type: "choice",
            prompt: "Choose the correct spelling: My best ___ lives nearby.",
            options: [
                { id: "a", text: "freind" },
                { id: "b", text: "friend" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Write the word correctly: I saw her ___.",
            answer: "yesterday",
        },
        {
            type: "choice",
            prompt: "Choose the correct spelling: We left ___ it rained.",
            options: [
                { id: "a", text: "becuase" },
                { id: "b", text: "because" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: We chose a ___ route.",
            answer: "different",
        },
        {
            type: "choice",
            prompt: "Choose the correct spelling: See you ___ morning.",
            options: [
                { id: "a", text: "tomorow" },
                { id: "b", text: "tomorrow" },
            ],
            answerId: "b",
        },
    ],
    tense: [
        {
            type: "choice",
            prompt: "Choose the right form: They ___ to the park now.",
            options: [
                { id: "a", text: "are going" },
                { id: "b", text: "go" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: I ___ a letter yesterday.",
            answer: "wrote",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["a", "was", "book", "reading", "he"],
            answer: "He was reading a book",
        },
    ],
    form: [
        {
            type: "choice",
            prompt: "Choose the right form: This ___ my new bag.",
            options: [
                { id: "a", text: "are" },
                { id: "b", text: "is" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: They ___ happy today.",
            answer: "are",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["the", "on", "books", "table", "are", "the"],
            answer: "The books are on the table",
        },
    ],
    order: [
        {
            type: "choice",
            prompt: "Choose the right word order: ___",
            options: [
                { id: "a", text: "Where is the shop?" },
                { id: "b", text: "Where the shop is?" },
            ],
            answerId: "a",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: What ___ you doing?",
            answer: "are",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["the", "where", "station", "is"],
            answer: "Where is the station",
        },
    ],
    lexis: [
        {
            type: "choice",
            prompt: "Choose the right word: I am ___ a film.",
            options: [
                { id: "a", text: "reading" },
                { id: "b", text: "watching" },
            ],
            answerId: "b",
        },
        {
            type: "gap-fill",
            prompt: "Fill in the gap: Please ___ the door.",
            answer: "close",
        },
        {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["a", "she", "decision", "made"],
            answer: "She made a decision",
        },
    ],
};

/** Задания паттерна: неизвестный ключ — пустой список (банк ничего не выдумывает). */
export function patternBank(pattern: string): readonly Quiz[] {
    return (ERROR_PATTERN_BANK as Record<string, readonly Quiz[]>)[pattern] ?? [];
}
