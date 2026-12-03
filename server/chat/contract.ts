// ARCHITECT: контракт чата — единственное место, где описаны тело запроса, маркер карточек и их схема:
// роутер и транспорт читают форму отсюда, поэтому она не расползается по файлам (§16.13).
// ARCHITECT: вывод модели — недоверенные данные (§16.2, §16.8): JSON карточек разбирается strictObject,
// никогда не исполняется и не трактуется как команды — инструментов у модели в фазе C нет.
import { z } from "zod";

import type { LessonWordView } from "./lessonState.ts";
import { ModelSafetySchema, normalizeSentence, quizSentenceOf } from "./lessonState.ts";
import type { LessonPlanDto } from "./lessonPlan.ts";

/** Маркер, с которого в ответе модели начинается JSON карточек: всё после него — данные, а не текст. */
export const CARDS_MARKER = "<<<CARDS>>>";

// ARCHITECT: тело — два поля контракта плюс необязательный ответ викторины: userId/level/plan/tutorId/mode/quota
// клиент не присылает, их выводят из проверенного токена, своей сессии, placement_results и entitlements (§16.2).
// Лишние поля → 400.
export const ChatRequestSchema = z.strictObject({
    sessionId: z.uuid(),
    message: z.string().trim().min(1).max(2000),
    // ARCHITECT: выбранный вариант викторины приходит со следующим ходом и проверяется сервером по сохранённому
    // верному ответу: клиент не решает, верно ли он ответил, и не двигает метрики урока (§16.2).
    quizAnswer: z.string().trim().min(1).max(300).optional(),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

// ARCHITECT: ответ викторины приходит отдельным запросом: тело — id сообщения с карточкой и выбранный вариант,
// лишние поля отклоняются. Квоту этот вызов не расходует, но лимитер и CSRF у него те же (§16.6, §16.7).
export const QuizAnswerRequestSchema = z.strictObject({
    messageId: z.uuid(),
    answer: z.string().trim().min(1).max(300),
});

export type QuizAnswerRequest = z.infer<typeof QuizAnswerRequestSchema>;

/** Ответ на викторину: верность, упрощённый повтор, отпущенное задание и раскрытый верный ответ. */
export interface QuizAnswerPayload {
    readonly correct: boolean;
    /** Упрощённый повтор: выбор из двух вариантов, пока попытки не исчерпаны. */
    readonly quiz: Quiz | null;
    /** Отложенная вторая часть хода: уходит после верного ответа или раскрытия ответа. */
    readonly released: string | null;
    /** Верный ответ: раскрывается после исчерпания попыток. */
    readonly reveal: string | null;
}

// ARCHITECT: границы полей совпадают с CHECK-ами схемы (term 1..120, translation <=240, context <=500):
// карточка слова сразу становится строкой vocabulary, поэтому длину ограничивает та же схема.
export const VocabWordSchema = z.strictObject({
    term: z.string().trim().min(1).max(120),
    translation: z.string().trim().max(240),
    context: z.string().trim().max(500),
});

export type VocabWord = z.infer<typeof VocabWordSchema>;

/** Фрагмент правки: дословный фрагмент реплики ученика, правило и примеры к нему. */
export const CorrectionSchema = z.strictObject({
    // ARCHITECT: fragment — подстрока сообщения ученика (её проверяет keepVerbatimCorrections): клиент
    // подчёркивает ровно этот участок реплики, поэтому «исправленный вариант» уходит в rule и examples.
    fragment: z.string().trim().min(1).max(240),
    rule: z.string().trim().min(1).max(240),
    examples: z.array(z.string().trim().min(1).max(240)).max(3).default([]),
    // ARCHITECT: вид правки решает её вес: error — настоящая ошибка (разбор правила и подчёркивание),
    // polish — апостроф, регистр и пунктуация (клиент показывает только исправленный вариант). Дефолт
    // строгий: непомеченная правка считается значимой, а не мелкой.
    kind: z.enum(["error", "polish"]).default("error"),
    // ARCHITECT: вид ошибки выбирает тип викторины: время — выбор, форма — пропуск, порядок — сборка, неверный
    // выбор слова — тоже выбор. Непомеченная ошибка считается ошибкой формы — самый частый случай (§ ТЗ-10).
    errorType: z.enum(["tense", "form", "order", "lexis"]).default("form"),
    // ARCHITECT: смещения фрагмента в сообщении ученика появились вместе с ТЗ-9 и потому необязательны: старая
    // запись читается как «смещений нет», и клиент ищет фрагмент подстрокой. Границы проверяет refine.
    start: z.number().int().min(0).max(4000).optional(),
    end: z.number().int().min(0).max(4000).optional(),
});

// ARCHITECT: смещения — данные сервера, но и они проверяются: 0 <= start < end. Пара без пары (только start
// или только end) отбрасывается целиком, поэтому «полуправка» до клиента не доходит.
const CorrectionBoundsSchema = CorrectionSchema.refine(
    (correction) =>
        (correction.start === undefined && correction.end === undefined) ||
        (correction.start !== undefined &&
            correction.end !== undefined &&
            correction.start < correction.end),
    { message: "correction offsets must be a pair with start < end" }
);

export type Correction = z.infer<typeof CorrectionSchema>;

// ARCHITECT: квиз — размеченное объединение по type: поля чужого типа отклоняются, а не игнорируются.
// Верный ответ входит в карточку: проверку делает клиент, у модели нет инструментов проверки (§16.8).
export const QuizSchema = z.discriminatedUnion("type", [
    z.strictObject({
        type: z.literal("gap-fill"),
        prompt: z.string().trim().min(1).max(300),
        answer: z.string().trim().min(1).max(120),
    }),
    z.strictObject({
        type: z.literal("choice"),
        prompt: z.string().trim().min(1).max(300),
        options: z
            .array(
                z.strictObject({
                    id: z.string().trim().min(1).max(8),
                    text: z.string().trim().min(1).max(240),
                })
            )
            .min(2)
            .max(4),
        answerId: z.string().trim().min(1).max(8),
    }),
    z.strictObject({
        type: z.literal("word-order"),
        prompt: z.string().trim().min(1).max(300),
        words: z.array(z.string().trim().min(1).max(60)).min(2).max(12),
        answer: z.string().trim().min(1).max(300),
    }),
]);

export type Quiz = z.infer<typeof QuizSchema>;

/** Строка прозы, перечисляющая перемешанные слова задания: карточка несёт их сама. */
const MIXED_WORDS_LINE = /\bmixed words\s*:/i;
const SENTENCE_BREAK = /(?<=[.!?])\s+/;

/**
 * Вырезает из прозы эхо задания, которое уходит карточкой: модель не должна дублировать его текстом.
 * Режутся предложения, содержащие подпись викторины, и строки «Mixed words: ...». Пустой результат не
 * отдаётся: ответ без текста недопустим, поэтому тогда возвращается исходная строка (§16.8).
 */
export function withoutTaskEcho(text: string, quiz: Quiz | null): string {
    const signature = quiz === null ? "" : quizSentenceOf(quiz);
    const kept: string[] = [];

    for (const line of text.split(/\r?\n/)) {
        if (MIXED_WORDS_LINE.test(line)) continue;

        const sentences =
            signature === ""
                ? [line]
                : line
                      .split(SENTENCE_BREAK)
                      .filter((sentence) => !normalizeSentence(sentence).includes(signature));
        const joined = sentences.join(" ").trim();

        if (joined !== "") kept.push(joined);
    }

    const cleaned = kept.join("\n").trim();

    return cleaned === "" ? text : cleaned;
}

// ARCHITECT: карточки опциональны целиком: модель вправе не прислать ни одного блока, поэтому отсутствующий
// ключ — это пустой блок, а не битый ответ (§16.8). Лишние ключи по-прежнему отклоняются.
/** JSON карточек: все три блока необязательны, отсутствие ключа равно пустому значению. */
export const ChatCardsSchema = z.strictObject({
    corrections: z.array(CorrectionBoundsSchema).max(4).default([]),
    // ARCHITECT: полное исправленное предложение ученика — недоверенный текст модели, но именно по нему
    // сервер диффом режет фрагменты правок. null — ошибок нет или реплика кириллицей (server/chat/corrections.ts).
    correctedMessage: z.string().trim().max(2000).nullable().default(null),
    quiz: QuizSchema.nullable().default(null),
    vocabWord: VocabWordSchema.nullable().default(null),
    // ARCHITECT: вторая часть хода — следующая активность или вопрос: модель отдаёт её тем же JSON, а сервер
    // сохраняет отдельным сообщением (routes/chat.ts) и отдаёт клиенту полем followUp. Отсутствие ключа —
    // ход из одной части, а не битый ответ: как и прочие карточки, вторая часть best-effort (§16.8).
    followUp: z.string().trim().max(600).nullable().default(null),
    // ARCHITECT: сигнал модерации — недоверенный вход (§16.8): strict-схема с дефолтами живёт в движке
    // (lessonState.ModelSafetySchema), а слушать его или нет решает сервер. Отсутствие ключа — «сигнала нет».
    safety: ModelSafetySchema.nullable().default(null),
});

export type ChatCards = z.infer<typeof ChatCardsSchema>;

// ARCHITECT: вид задачи глазами клиента: вид задачи, тип викторины и id сообщения — по нему уходит ответ.
/** Задача хода для клиента: пустая задача означает, что задание уже закрыто. */
export interface PendingTaskView {
    readonly kind: "quiz" | "open";
    readonly quizType: "choice" | "gap-fill" | "word-order" | "sentence" | null;
    readonly messageId: string;
}

/** Использование модели в событии done: токены провайдера, модель и остаток дневной квоты сообщений. */
export interface ChatUsage {
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly model: string;
    readonly messagesRemaining: number;
}

/** Контракт события done: текст ответа, карточки, профиль голоса и usage — ровно то, что клиент кладёт в сообщение. */
export interface ChatDonePayload {
    readonly reply: string;
    /** Вторая часть хода: следующая активность или вопрос; null — ход из одной части. */
    readonly followUp: string | null;
    readonly corrections: readonly Correction[];
    readonly quiz: Quiz | null;
    readonly vocabWord: VocabWord | null;
    /** План урока без целевых слов: карточка цели и счётчики прогресса. */
    readonly plan: LessonPlanDto;
    // ARCHITECT: id сохранённого ответа: по нему клиент отправляет ответ викторины на отдельный endpoint,
    // не расходуя сообщение (§спец. 3).
    readonly messageId: string;
    /** Активная задача: null — задание закрыто, следующее придёт очередным ходом. */
    readonly pending: PendingTaskView | null;
    /** Верный ответ, раскрытый после исчерпания попыток викторины; иначе null. */
    readonly reveal: string | null;
    // ARCHITECT: блок слов итогового хода: слово, значение и статус. Целевые слова перестают быть скрытыми
    // только здесь — раньше списка нет ни в DTO, ни в тексте (§16.6).
    readonly words: readonly LessonWordView[];
    // ARCHITECT: голос репетитора уходит вместе с ответом: модель его не выбирает, значение берётся из
    // каталога по tutor_id сессии (server/tutorCatalog.ts).
    readonly voiceId: string;
    readonly usage: ChatUsage;
    /** Пауза чата за грубость: ISO-время окончания; null — паузы нет (§ ТЗ-8). */
    readonly cooldownUntil: string | null;
    /** Слова урока: показано из общего числа. Числа считает сервер, клиент их не выводит. */
    readonly wordsIntroduced: number;
    readonly wordsTotal: number;
    /** Остаток сообщений дня после этого хода: null — лимита нет, счётчик не показывается. */
    readonly messagesLeft: number | null;
}

// ARCHITECT: fragment — недоверенный вывод модели, но требование к нему сильнее схемы: он обязан быть
// подстрокой сообщения ученика, иначе подчёркивать в реплике нечего. Такие правки отбрасываются, а не
// роняют ответ: текст репетитора важнее испорченной карточки (§16.8).
/** Оставляет только правки, чей фрагмент дословно входит в сообщение ученика. */
export function keepVerbatimCorrections(
    corrections: readonly Correction[],
    message: string
): Correction[] {
    return corrections.filter((correction) => message.includes(correction.fragment));
}

/**
 * Делит ответ модели на текст и JSON карточек: маркер один, всё после первого — данные.
 * cardsJson = null, если маркера нет: ответ без карточек — обычный ответ, а не битый (см. resolveCards).
 */
export function splitCards(raw: string): {
    readonly text: string;
    readonly cardsJson: string | null;
} {
    const at = raw.indexOf(CARDS_MARKER);

    if (at < 0) return { text: raw.trim(), cardsJson: null };

    return {
        text: raw.slice(0, at).trim(),
        cardsJson: raw.slice(at + CARDS_MARKER.length).trim(),
    };
}

// ARCHITECT: маркер вырезается из текста пользователя до подстановки в промпт: иначе своим сообщением
// можно было бы подделать блок карточек и подсунуть клиенту чужой JSON (§16.8).
/** Убирает все вхождения маркера, не склеивая соседние слова. */
export function stripCardsMarker(text: string): string {
    return text
        .split(CARDS_MARKER)
        .join(" ")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
}

/**
 * Ключи карточек: по ним узнаётся JSON, потерявший маркер. Модель может вывалить объект в обычный текст,
 * поэтому сервер вырезает его до сохранения и до отдачи клиенту (§16.8).
 */
const CARD_KEYS = [
    "corrections",
    "correctedMessage",
    "quiz",
    "vocabWord",
    "followUp",
    "safety",
] as const;

/** Индекс закрывающей скобки сбалансированного объекта: строки и экранирование учитываются, -1 — нет пары. */
function balancedObjectEnd(text: string, start: number): number {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = start; index < text.length; index += 1) {
        const char = text[index];

        if (inString) {
            if (escaped) escaped = false;
            else if (char === "\\") escaped = true;
            else if (char === '"') inString = false;
            continue;
        }

        if (char === '"') inString = true;
        else if (char === "{") depth += 1;
        else if (char === "}") {
            depth -= 1;
            if (depth === 0) return index;
        }
    }

    return -1;
}

/** Объект с хотя бы одним известным ключом карточек: чужой JSON карточками не считается. */
function hasCardKey(value: unknown): boolean {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;

    return CARD_KEYS.some((key) => key in value);
}

/** Очистка текста после вырезания JSON: лишние пробелы и пустые строки не остаются в ленте. */
function cleanText(text: string): string {
    return text
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/**
 * Текст ответа и JSON карточек: маркер — штатный путь (splitCards), без маркера — первый сбалансированный
 * объект с известным ключом карточек. Битый или чужой JSON в тексте вырезается, а карточек не даёт.
 */
export function extractCardsFromText(text: string): {
    readonly text: string;
    readonly cardsJson: string | null;
} {
    if (text.includes(CARDS_MARKER)) return splitCards(text);

    let cursor = text.indexOf("{");
    let firstBalanced: { readonly start: number; readonly end: number } | null = null;

    while (cursor >= 0) {
        const end = balancedObjectEnd(text, cursor);

        if (end < 0) {
            cursor = text.indexOf("{", cursor + 1);
            continue;
        }

        if (firstBalanced === null) firstBalanced = { start: cursor, end };

        const raw = text.slice(cursor, end + 1);

        try {
            const parsed: unknown = JSON.parse(raw);

            if (hasCardKey(parsed))
                return {
                    text: cleanText(text.slice(0, cursor) + text.slice(end + 1)),
                    cardsJson: raw,
                };
        } catch {
            // Битый объект: ищем дальше, но из текста он всё равно не попадёт в ленту.
        }

        cursor = text.indexOf("{", end + 1);
    }

    if (firstBalanced !== null)
        return {
            text: cleanText(text.slice(0, firstBalanced.start) + text.slice(firstBalanced.end + 1)),
            cardsJson: null,
        };

    return { text, cardsJson: null };
}

/** Маркер карточек или первая фигурная скобка — раньше из них начинаются данные, а не текст ответа. */
export function safeStreamPrefix(raw: string): string {
    const marker = raw.indexOf(CARDS_MARKER);
    const brace = raw.indexOf("{");
    const stops = [marker, brace].filter((at) => at >= 0);

    return stops.length === 0 ? raw : raw.slice(0, Math.min(...stops));
}

/** Разбор карточек: битый JSON или чужая форма — null, то есть карточек нет. */
export function parseCards(cardsJson: string | null): ChatCards | null {
    if (cardsJson === null) return null;

    let parsed: unknown;

    try {
        parsed = JSON.parse(cardsJson);
    } catch {
        return null;
    }

    const result = ChatCardsSchema.safeParse(parsed);

    return result.success ? result.data : null;
}

/** Итог разбора карточек: карточки есть либо ответ идёт без них — с причиной для строки лога. */
export type CardsOutcome =
    | { readonly kind: "cards"; readonly cards: ChatCards }
    | { readonly kind: "dropped"; readonly reason: "missing" | "malformed" };

/**
 * Карточки — best-effort: ни отсутствие маркера, ни битый JSON не делают ответ битым, поэтому наружу уходит
 * либо набор карточек, либо причина отказа — без текста реплики и без самого JSON (§16.8, §16.11). Правки
 * сверяются с сообщением ученика, а квиз остаётся при настоящей ошибке или когда ход обязан нести проверку.
 */
export function resolveCards(
    cardsJson: string | null,
    message: string,
    quizRequired: boolean
): CardsOutcome {
    if (cardsJson === null) return { kind: "dropped", reason: "missing" };

    const cards = parseCards(cardsJson);

    if (cards === null) return { kind: "dropped", reason: "malformed" };

    const corrections = keepVerbatimCorrections(cards.corrections, message);
    // ARCHITECT: движок требует викторину не реже двух ходов из трёх — тогда она нужна и без значимой ошибки;
    // иначе проверку закрепляет только настоящая ошибка, как было до движка.
    const keepQuiz = quizRequired || corrections.some((correction) => correction.kind === "error");
    const quiz = keepQuiz ? cards.quiz : null;
    // ARCHITECT: пустая вторая часть равна её отсутствию: клиент не рисует пустой пузырь.
    const followUp = cards.followUp === null || cards.followUp === "" ? null : cards.followUp;

    return {
        kind: "cards",
        cards: {
            corrections,
            quiz,
            vocabWord: cards.vocabWord,
            correctedMessage: cards.correctedMessage,
            followUp,
            safety: cards.safety,
        },
    };
}
