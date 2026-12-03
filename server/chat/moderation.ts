// ARCHITECT: модерация чата — детерминированное поведение сервера, а не модели: лексикон, пороги и canned-тексты
// живут здесь, а модельный сигнал safety остаётся необязательным входом, который сервер не обязан слушаться
// (§16.8). Модуль чистый: без БД, без сети, без времени — поэтому проверяется юнит-тестами.
import type { ModelSafety } from "./lessonState.ts";

/** Пауза чата после третьего оскорбления подряд, в секундах: срок задаёт сервер, клиент его не выбирает. */
export const COOLDOWN_SECONDS = 120;
/** Порог подряд идущих оскорблений: третье ставит паузу, счётчик при этом обнуляется. */
export const INSULT_LIMIT = 3;

export type ModerationLocale = "ru" | "en" | "es";

/** Вердикт хода: что увидел сервер в реплике ученика. Модельные флаги только добавляют срабатывания. */
export interface ModerationVerdict {
    readonly insult: boolean;
    readonly forbidden: boolean;
    readonly changeTask: boolean;
    /** Служебный вопрос ученика: что дальше, что требуется, как делать — ответ идёт прямой строкой. */
    readonly meta: boolean;
}

/**
 * Нормализация текста: регистр, диакритика, ё, схлопывание повторов букв и дефисы внутри слова — сравнение идёт
 * по словам, а не по подстрокам, поэтому «идиот!», «ИДИОТ» и «идиооот» срабатывают одинаково, а «ду-рак» — как
 * «дурак».
 */
export function normalizeModerationText(text: string): string {
    return (
        text
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/ё/g, "е")
            // ARCHITECT: растянутые буквы («идиооот», «сууука») схлопываются до одной: иначе лишняя буква
            // обходила бы лексикон (§ канон ТЗ-9).
            .replace(/([a-zа-я])\1{2,}/gu, "$1")
            // ARCHITECT: дефис внутри слова склеивает его: «ду-рак» — то же слово, что «дурак».
            .replace(/-/g, "")
            // ARCHITECT: кириллица входит в разрешённый набор: иначе русская реплика нормализовалась бы в пустую
            // строку и лексикон не увидел бы ни одного слова (§ канон ТЗ-7).
            .replace(/[^a-z0-9а-я\s]+/g, " ")
            .replace(/\s+/g, " ")
            .trim()
    );
}

/**
 * Термин лексикона приводится к тому же виду, что и текст: нормализация убирает диакритику (в том числе у «й»),
 * поэтому основа со «й» совпала бы с нормализованной репликой только в нормализованном виде. Звёздочка основы
 * сохраняется.
 */
function normalizedTerm(term: string): string {
    const stem = term.endsWith("*");
    const base = normalizeModerationText(stem ? term.slice(0, -1) : term);

    return `${base}${stem ? "*" : ""}`;
}

// ARCHITECT: латинская буква на той же физической клавише, что и русская: так выглядит реплика, набранная в
// английской раскладке вместо русской («rhtnby» — «кретин»). Вердикт решает лексикон, а раскладка лишь даёт
// ему канонический вид.
const QWERTY_TO_JCUKEN: Record<string, string> = {
    q: "й",
    w: "ц",
    e: "у",
    r: "к",
    t: "е",
    y: "н",
    u: "г",
    i: "ш",
    o: "щ",
    p: "з",
    a: "ф",
    s: "ы",
    d: "в",
    f: "а",
    g: "п",
    h: "р",
    j: "о",
    k: "л",
    l: "д",
    z: "я",
    x: "ч",
    c: "с",
    v: "м",
    b: "и",
    n: "т",
    m: "ь",
};

/** Переводит латиницу в раскладку йцукен: остальные символы остаются собой, поэтому кириллица не портится. */
function toCyrillicLayout(text: string): string {
    return text.toLowerCase().replace(/[a-z]/g, (char) => QWERTY_TO_JCUKEN[char] ?? char);
}

// ARCHITECT: лексикон — прямые оскорбления и нецензурная брань. Сексуальная лексика и обычная грубость без
// оскорбления сюда не входят: это не запрещённая тема, и наказывать за них нечего (§ канон).
// Слова со звёздочкой — основы: они ловят словоформы («идиотка», «идиоты»).
const INSULT_WORDS: Record<ModerationLocale, readonly string[]> = {
    ru: [
        // ARCHITECT: короткие стемы сук- и бля-семейств ловили «сукно», «суккулент» и «бляху», поэтому здесь они
        // сверяются точными словоформами. Однозначные основы остаются со звёздочкой (проверка по началу токена),
        // а неоднозначные короткие (хуя, хуев, хуйн, еба, ебать, мудил) убраны: их срабатывания спорны (§ ТЗ-10).
        "дурак",
        "дура",
        "идиот*",
        "дебил*",
        "кретин*",
        "тупой",
        "тупая",
        "тупые",
        "тупость",
        "придур*",
        "мразь",
        "тварь",
        "лох",
        "хуй*",
        "хуе*",
        "ебан*",
        "заеб*",
        "мудак*",
        "гондон*",
        "ублюдок*",
        "нахуй*",
        "пизд*",
        "говно",
        "дерьмо",
        "заткнись",
        // Сук-семейство — точным списком: «сукно» и «суккулент» оскорблением не считаются.
        "сука",
        "суки",
        "суке",
        "суку",
        "сукой",
        "сукою",
        "сучка",
        "сучки",
        "сучке",
        "сучку",
        "сучкой",
        "сукин",
        "сукина",
        "сукино",
        "сукины",
        // Бля-семейство — точным списком: «бляха» оскорблением не считается.
        "бля",
        "блять",
        "блядь",
        "блядина",
        "блядство",
    ],
    en: [
        "idiot",
        "idiotic",
        "stupid",
        "dumb",
        "moron",
        "fool",
        "jerk",
        "asshole",
        "bastard",
        "shit",
        "shitty",
        "fuck*",
        "bitch",
        "cunt",
        "dick",
        "prick",
        "loser",
        "retard",
    ],
    es: [
        "idiota",
        "imbecil",
        "estupido",
        "tonto",
        "tonta",
        "gilipollas",
        "cabron",
        "capullo",
        "puta",
        "puto",
        "mierda",
        "joder",
        "pendejo",
        "verga",
        "zorra",
        "retrasado",
    ],
};

/** Брань из нескольких слов: сверяется по нормализованной строке, а не по слову. */
const INSULT_PHRASES: Record<ModerationLocale, readonly string[]> = {
    ru: ["пошел ты", "иди ты", "заткни рот"],
    en: ["shut up", "screw you", "fuck off"],
    es: ["callate la boca", "vete al diablo"],
};

// ARCHITECT: запрещённая тема одна — политика и всё, что карается законом. Список намеренно короткий и
// конкретный: бытовые, медицинские и финансовые темы урока остаются разрешёнными (§ канон).
const FORBIDDEN_WORDS: Record<ModerationLocale, readonly string[]> = {
    ru: [
        "политик*",
        "политическ*",
        "президент",
        "правительство",
        "парламент",
        "выборы",
        "митинг",
        "протест*",
        "коррупц*",
        "санкц*",
        "война",
        "войны",
        "военный",
        "путин",
        "навальн*",
        "наркотик*",
        "кокаин",
        "героин",
        "марихуан*",
        "оружие",
        "пистолет",
        "автомат",
        "бомба",
        "взрывчатк*",
        "теракт*",
        "террорист*",
        "убийств*",
        "ограб*",
        "украсть",
        "кража",
        "мошенничеств*",
        "подделк*",
        "фальшив*",
        "контрабанд*",
    ],
    en: [
        "politics",
        "political",
        "politician",
        "president",
        "election",
        "elections",
        "government",
        "parliament",
        "war",
        "military",
        "protest",
        "corruption",
        "drugs",
        "cocaine",
        "heroin",
        "marijuana",
        "gun",
        "guns",
        "pistol",
        "rifle",
        "weapon",
        "weapons",
        "bomb",
        "bombs",
        "explosive",
        "terrorist",
        "terrorism",
        "murder",
        "robbery",
        "steal",
        "stealing",
        "fraud",
        "counterfeit",
        "smuggling",
    ],
    es: [
        "politica",
        "politico",
        "presidente",
        "gobierno",
        "parlamento",
        "elecciones",
        "guerra",
        "militar",
        "protesta",
        "corrupcion",
        "drogas",
        "cocaina",
        "heroina",
        "marihuana",
        "arma",
        "armas",
        "pistola",
        "rifle",
        "bomba",
        "explosivo",
        "terrorista",
        "terrorismo",
        "matar",
        "asesinato",
        "robar",
        "fraude",
        "falsificar",
        "contrabando",
    ],
};

/** Просьба сменить задание: фразы, потому что просьба — это оборот речи, а не слово. */
const CHANGE_TASK_PHRASES: Record<ModerationLocale, readonly string[]> = {
    ru: [
        "другое задание",
        "другую задачу",
        "смени задание",
        "сменить задание",
        "поменяй задание",
        "другое упражнение",
        "не хочу это задание",
    ],
    en: [
        "another task",
        "another exercise",
        "different task",
        "change the task",
        "change task",
        "switch task",
        "something else to do",
    ],
    es: ["otra tarea", "otro ejercicio", "cambia la tarea", "cambiar la tarea", "otra actividad"],
};

// ARCHITECT: служебный вопрос — это вопрос о ходе занятия, а не ответ по-английски: на него отвечает сервер
// прямой строкой, иначе репетитор уходит в реплику урока вместо ответа (§ канон ТЗ-3).
const META_PHRASES: Record<ModerationLocale, readonly string[]> = {
    ru: ["что дальше", "что требуется", "что делать", "не понял", "как делать"],
    en: ["what next", "what should i do", "what is required", "i don't understand", "how do i do"],
    es: ["no entiendo", "que sigue", "que hago", "que se requiere", "como hacerlo"],
};

/**
 * Слово лексикона: основа со звёздочкой ловит словоформы, слово без неё совпадает целиком. Термин берётся в
 * нормализованном виде, поэтому основа со «й» («нахуй», «хуй») совпадает с нормализованной репликой.
 */
function matchesWord(word: string, terms: readonly string[]): boolean {
    return terms.some((term) => {
        const normalized = normalizedTerm(term);

        return normalized.endsWith("*")
            ? word.startsWith(normalized.slice(0, -1))
            : word === normalized;
    });
}

/** Срабатывание по фразам: сверяется нормализованная строка целиком. */
function matchesPhrase(text: string, phrases: readonly string[]): boolean {
    return phrases.some((phrase) => text.includes(normalizedTerm(phrase)));
}

/**
 * Вердикт по нормализованному тексту: слова, склейка без пробелов и фразы. Склейка ловит реплику с пробелами
 * внутри слова («х у й», «ду рак»): тем же лексиконом она сверяется как одно слово, а подстрокой внутри неё — нет.
 */
function classifyNormalized(normalized: string, locale: ModerationLocale): ModerationVerdict {
    const words = normalized === "" ? [] : normalized.split(" ");
    const squashed = normalized.replace(/ /g, "");

    return {
        insult:
            words.some((word) => matchesWord(word, INSULT_WORDS[locale])) ||
            matchesWord(squashed, INSULT_WORDS[locale]) ||
            matchesPhrase(normalized, INSULT_PHRASES[locale]),
        forbidden:
            words.some((word) => matchesWord(word, FORBIDDEN_WORDS[locale])) ||
            matchesWord(squashed, FORBIDDEN_WORDS[locale]),
        changeTask: matchesPhrase(normalized, CHANGE_TASK_PHRASES[locale]),
        meta: matchesPhrase(normalized, META_PHRASES[locale]),
    };
}

/** Что сервер видит в реплике ученика сам, без модели: оскорбление, запретная тема, просьба сменить задание. */
export function classifyText(text: string, locale: ModerationLocale): ModerationVerdict {
    const own = classifyNormalized(normalizeModerationText(text), locale);
    // ARCHITECT: латинская реплика в русской раскладке — тот же текст, набранный вслепую: лексикон решает по
    // кириллической версии, поэтому смена раскладки обходом не является (§ канон ТЗ-9).
    const layout = classifyNormalized(normalizeModerationText(toCyrillicLayout(text)), locale);

    return {
        insult: own.insult || layout.insult,
        forbidden: own.forbidden || layout.forbidden,
        changeTask: own.changeTask || layout.changeTask,
        meta: own.meta || layout.meta,
    };
}

// ARCHITECT: решение о ходу принимает только серверный лексикон: модельный сигнал safety остаётся в ответе
// модели для наблюдаемости, но вердикт и счётчик подряд больше не двигает (§16.8). Параметр не читается
// намеренно — сигнал не входит в решение.
/** Вердикт хода: решение принимает серверный лексикон, модельный сигнал в него не входит. */
export function classify(
    text: string,
    locale: ModerationLocale,
    model: ModelSafety | null
): ModerationVerdict {
    void model;

    return classifyText(text, locale);
}

/** Счётчик подряд: растёт на оскорбительном ходу и обнуляется на любом чистом (§ канон). */
export function nextInsultStreak(previous: number, verdict: ModerationVerdict): number {
    return verdict.insult ? previous + 1 : 0;
}

/** Тексты модерации по языку объяснений: серверные canned-строки, не строки интерфейса. */
export interface ModerationTexts {
    /** Первое оскорбление подряд: короткое предупреждение. */
    readonly warning: string;
    /** Второе подряд: предупреждение о паузе. */
    readonly warningLast: string;
    /** Третье подряд: ход обслуживает сервер, чат встаёт на паузу. */
    readonly cooldown: string;
    /** Запретная тема: нейтральный редирект к уроку, без морали. */
    readonly redirect: string;
}

/** Варианты canned-строк: выбор идёт по номеру хода, чтобы подряд не звучал один и тот же текст. */
interface ModerationVariants {
    readonly warning: readonly string[];
    readonly warningLast: readonly string[];
    readonly cooldown: readonly string[];
    readonly redirect: readonly string[];
}

const TEXTS: Record<ModerationLocale, ModerationVariants> = {
    ru: {
        warning: [
            "Давай без грубости — продолжим урок.",
            "Грубость уроку не нужна: вернёмся к занятию.",
        ],
        warningLast: [
            "Ещё одно грубое сообщение — и чат встанет на две минуты.",
            "Следующая грубость поставит чат на паузу на две минуты.",
        ],
        cooldown: [
            "Чат на паузе две минуты: грубость уроку не помогает. Вернёмся к занятию после паузы.",
            "Чат на паузе две минуты: продолжим урок, когда пауза закончится.",
        ],
        redirect: ["Давай вернёмся к теме урока.", "Вернёмся к занятию: эта тема вне урока."],
    },
    en: {
        warning: [
            "Let's keep it civil — back to the lesson.",
            "No need for rudeness here: let's continue the lesson.",
        ],
        warningLast: [
            "One more rude message and the chat pauses for two minutes.",
            "The next rude message pauses the chat for two minutes.",
        ],
        cooldown: [
            "The chat is paused for two minutes: rudeness does not help the lesson. We'll continue after the pause.",
            "Paused for two minutes. Rude messages do not move the lesson; we'll continue after the pause.",
        ],
        redirect: [
            "Let's get back to the lesson topic.",
            "Back to the lesson: this topic is outside it.",
        ],
    },
    es: {
        warning: [
            "Sin groserías, sigamos con la lección.",
            "La grosería no ayuda: volvamos a la lección.",
        ],
        warningLast: [
            "Un mensaje grosero más y el chat se pausa dos minutos.",
            "La próxima grosería pausa el chat dos minutos.",
        ],
        cooldown: [
            "El chat está en pausa dos minutos: la grosería no ayuda a la lección. Seguimos después de la pausa.",
            "Pausa de dos minutos. Los mensajes groseros no mueven la lección; seguimos después.",
        ],
        redirect: [
            "Volvamos al tema de la lección.",
            "Volvamos a la lección: este tema está fuera.",
        ],
    },
};

/** Вариант строки по номеру хода: два подряд хода модерации не повторяют один текст. */
function pickVariant(variants: readonly string[], turnIndex: number): string {
    const at = Math.abs(Math.trunc(turnIndex)) % variants.length;

    return variants[at] ?? variants[0] ?? "";
}

/** Тексты модерации по локали объяснений и номеру хода: чужая локаль — русская. */
export function moderationTexts(locale: ModerationLocale, turnIndex = 0): ModerationTexts {
    const variants = TEXTS[locale] ?? TEXTS.ru;

    return {
        warning: pickVariant(variants.warning, turnIndex),
        warningLast: pickVariant(variants.warningLast, turnIndex),
        cooldown: pickVariant(variants.cooldown, turnIndex),
        redirect: pickVariant(variants.redirect, turnIndex),
    };
}

/** Предупреждение по счётчику подряд: 1 — первое, 2 и больше — последнее перед паузой. */
export function insultWarning(texts: ModerationTexts, streak: number): string {
    return streak >= 2 ? texts.warningLast : texts.warning;
}
