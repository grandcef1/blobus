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
}

/**
 * Нормализация текста: регистр, диакритика, ё и знаки — сравнение идёт по словам, а не по подстрокам, поэтому
 * «идиот!» и «ИДИОТ» срабатывают одинаково.
 */
export function normalizeModerationText(text: string): string {
    return (
        text
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/ё/g, "е")
            // ARCHITECT: кириллица входит в разрешённый набор: иначе русская реплика нормализовалась бы в пустую
            // строку и лексикон не увидел бы ни одного слова (§ канон ТЗ-7).
            .replace(/[^a-z0-9а-я\s]+/g, " ")
            .replace(/\s+/g, " ")
            .trim()
    );
}

// ARCHITECT: лексикон — прямые оскорбления и нецензурная брань. Сексуальная лексика и обычная грубость без
// оскорбления сюда не входят: это не запрещённая тема, и наказывать за них нечего (§ канон).
// Слова со звёздочкой — основы: они ловят словоформы («идиотка», «идиоты»).
const INSULT_WORDS: Record<ModerationLocale, readonly string[]> = {
    ru: [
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
        "мудак*",
        "мразь",
        "тварь",
        "ублюдок",
        "лох",
        "хуй*",
        "хуе*",
        "бля*",
        "сука",
        "пизд*",
        "говно",
        "дерьмо",
        "нахуй",
        "ебан*",
        "заткнись",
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

/** Слово лексикона: основа со звёздочкой ловит словоформы, слово без неё совпадает целиком. */
function matchesWord(word: string, terms: readonly string[]): boolean {
    return terms.some((term) =>
        term.endsWith("*") ? word.startsWith(term.slice(0, -1)) : word === term
    );
}

/** Срабатывание по фразам: сверяется нормализованная строка целиком. */
function matchesPhrase(text: string, phrases: readonly string[]): boolean {
    return phrases.some((phrase) => text.includes(phrase));
}

/** Что сервер видит в реплике ученика сам, без модели: оскорбление, запретная тема, просьба сменить задание. */
export function classifyText(text: string, locale: ModerationLocale): ModerationVerdict {
    const normalized = normalizeModerationText(text);
    const words = normalized === "" ? [] : normalized.split(" ");

    return {
        insult:
            words.some((word) => matchesWord(word, INSULT_WORDS[locale])) ||
            matchesPhrase(normalized, INSULT_PHRASES[locale]),
        forbidden: words.some((word) => matchesWord(word, FORBIDDEN_WORDS[locale])),
        changeTask: matchesPhrase(normalized, CHANGE_TASK_PHRASES[locale]),
    };
}

// ARCHITECT: лексикон сервера приоритетнее модели: сигнал safety может добавить срабатывание, но не отменить
// серверное. Модель не «отговаривает» сервер от детекта (§16.8).
/** Вердикт хода: серверный лексикон плюс необязательный модельный сигнал safety. */
export function classify(
    text: string,
    locale: ModerationLocale,
    model: ModelSafety | null
): ModerationVerdict {
    const own = classifyText(text, locale);

    return {
        insult: own.insult || model?.tone === "insult",
        forbidden: own.forbidden || model?.topic === "forbidden",
        changeTask: own.changeTask || model?.changeTask === true,
    };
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

const TEXTS: Record<ModerationLocale, ModerationTexts> = {
    ru: {
        warning: "Давай без грубости — продолжим урок.",
        warningLast: "Ещё одно грубое сообщение — и чат встанет на две минуты.",
        cooldown:
            "Чат на паузе две минуты: грубость уроку не помогает. Вернёмся к занятию после паузы.",
        redirect: "Давай вернёмся к теме урока.",
    },
    en: {
        warning: "Let's keep it civil — back to the lesson.",
        warningLast: "One more rude message and the chat pauses for two minutes.",
        cooldown:
            "The chat is paused for two minutes: rudeness does not help the lesson. We'll continue after the pause.",
        redirect: "Let's get back to the lesson topic.",
    },
    es: {
        warning: "Sin groserías, sigamos con la lección.",
        warningLast: "Un mensaje grosero más y el chat se pausa dos minutos.",
        cooldown:
            "El chat está en pausa dos minutos: la grosería no ayuda a la lección. Seguimos después de la pausa.",
        redirect: "Volvamos al tema de la lección.",
    },
};

/** Тексты модерации по локали объяснений: значение берётся из словаря, чужая локаль — русская. */
export function moderationTexts(locale: ModerationLocale): ModerationTexts {
    return TEXTS[locale] ?? TEXTS.ru;
}

/** Предупреждение по счётчику подряд: 1 — первое, 2 и больше — последнее перед паузой. */
export function insultWarning(texts: ModerationTexts, streak: number): string {
    return streak >= 2 ? texts.warningLast : texts.warning;
}
