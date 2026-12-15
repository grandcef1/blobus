// ARCHITECT: контракт чата — единственное место, где описаны тело запроса, маркер карточек и их схема:
// роутер и транспорт читают форму отсюда, поэтому она не расползается по файлам (§16.13).
// ARCHITECT: вывод модели — недоверенные данные (§16.2, §16.8): JSON карточек разбирается strictObject,
// никогда не исполняется и не трактуется как команды — инструментов у модели в фазе C нет.
import { z } from "zod";

import type { LessonWordView } from "./lessonState.ts";
import {
    LESSON_WORD_COUNT,
    ModelSafetySchema,
    normalizeSentence,
    quizSentenceOf,
} from "./lessonState.ts";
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
    readonly task: string | null;
    readonly taskTranslation: string | null;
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
//
// ARCHITECT: translation необязателен: серверный банк заданий собирается без него, а точный тип Quiz обязан
// допускать отсутствие поля, иначе переписывать каждое задание банка. Сервер везде читает его как `?? null`,
// поэтому пустое значение и null значат одно (§ ТЗ-9).
const QuizTranslationSchema = z.string().max(240).nullable().optional();

export const QuizSchema = z.discriminatedUnion("type", [
    z.strictObject({
        type: z.literal("gap-fill"),
        prompt: z.string().trim().min(1).max(300),
        answer: z.string().trim().min(1).max(120),
        translation: QuizTranslationSchema,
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
        translation: QuizTranslationSchema,
    }),
    z.strictObject({
        type: z.literal("word-order"),
        prompt: z.string().trim().min(1).max(300),
        words: z.array(z.string().trim().min(1).max(60)).min(2).max(12),
        answer: z.string().trim().min(1).max(300),
        translation: QuizTranslationSchema,
    }),
]);

export type Quiz = z.infer<typeof QuizSchema>;

/** Строка прозы, перечисляющая перемешанные слова задания: карточка несёт их сама. */
const MIXED_WORDS_LINE = /\bmixed words\s*:/i;
const SENTENCE_BREAK = /(?<=[.!?])\s+/;

// ARCHITECT: банк нейтральных строк для пустых ответов после серверной фильтрации прозы.
// Линейный порядок для детерминизма, многоязычность для ротации и нейтральности (§16.8).
export const NEUTRAL_LINES = [
    "I'll let you try it first.",
    "What would you say here?",
    "How would you put it?",
    "I'm listening.",
    "Let's see what you come up with.",
    "I'm curious to hear your version.",
    "Déjalo ahí para que lo intentes primero.",
    "¿Qué dirías aquí?",
    "Vamos a ver qué se te ocurre.",
    "Скажи, как бы ты выразил это.",
    "Попробуй сказать это сам.",
    "Интересно услышать твой вариант.",
] as const;

// ARCHITECT: границы слова для русских и испанских паттернов: \b не работает с кириллицей и диакритикой, поэтому
// слово ограничивается соседними буквами явно — иначе «вариант» ловил бы «варианты» лишь случайно, а «опция»
// внутри «опционный» считалась бы заданием (§ ТЗ-28).
function localeWordPattern(source: string): RegExp {
    return new RegExp(`(?<![a-zа-яёáéíóúñü])${source}(?![a-zа-яёáéíóúñü])`, "iu");
}

// ARCHITECT: многоязычные паттерны авторской прозы моделей — задания, итоги, словарные вопросы, личное.
// Модель не должна пересказывать задания и подводить итоги текстом (§ ТЗ-10).
const PROSE_TASK_PATTERNS = [
    // Задания на выбор (английский)
    /\b(please\s+)?(choose|select|pick)\s+(the\s+)?(correct|right|proper)\s+(one|answer|option|word|form)\b/i,
    /\b(which|what)\s+(one|option|word)\s+(is\s+)?(correct|right|appropriate)\b/i,
    /\b(make|take)\s+your\s+choice\b/i,
    /\bmark\s+your\s+answer\b/i,
    // Задания на пропуск (английский)
    /\b(fill\s+(in|out)|complete)\s+the\s+(gap|blank|sentence)\b/i,
    /\b(insert|enter|write)\s+the\s+(missing|correct)\s+word\b/i,
    /\bwhat\s+(word\s+)?(goes|fits)\s+here\b/i,
    // Задания на порядок слов (английский)
    /\b(put|arrange|order)\s+the\s+words\s+(in\s+)?(correct|right|proper)\s+order\b/i,
    /\b(reorder|rearrange)\s+the\s+(words|sentence)\b/i,
    // Испанские паттерны
    localeWordPattern("(elige|selecciona|marca)\\s+(la\\s+)?opción\\s+(correcta|adecuada)"),
    localeWordPattern("(completa|rellena)\\s+el\\s+(espacio|hueco)"),
    localeWordPattern("(coloca|ordena)\\s+las\\s+palabras\\s+(en\\s+)?orden"),
    // Русские паттерны
    localeWordPattern("(выберите|отметьте|укажите)\\s+(правильный|корректный)\\s+(вариант|ответ)"),
    localeWordPattern("(заполните|вставьте)\\s+(пропуск|пробел)"),
    localeWordPattern("(расставьте|упорядочите)\\s+слова\\s+(в\\s+)?правильном\\s+порядке"),
    localeWordPattern("^(исправь|исправьте)\\s+ошибку"),
    /use the target words/i,
] as const;

const SUMMARY_PHRASES = [
    // Английские подводящие фразы
    /\b(in\s+|to\s+)?summary\b/i,
    /\bto\s+wrap\s+up\b/i,
    /\b(in\s+)?conclusion\b/i,
    /\ball\s+in\s+all\b/i,
    // Русские подводящие фразы
    localeWordPattern("завершая"),
    localeWordPattern("подводя\\s+итоги?"),
    localeWordPattern("в\\s+итоге"),
    // Испанские подводящие фразы
    localeWordPattern("en\\s+resumen"),
    localeWordPattern("para\\s+resumir"),
    localeWordPattern("en\\s+conclusión"),
    localeWordPattern("resumiendo"),
] as const;

// ARCHITECT: stripDictionaryQuestion удаляет только предложения добавить слово в словарь,
// а не вопросы о значении слова. Вопросы о значении — это нормальная проза репетитора.
const DICTIONARY_ADDITION_PATTERNS = [
    // Английские предложения добавить в словарь
    /\badd\s+(the\s+)?(word|term|vocabulary)\s+(to\s+)?(your\s+)?dictionary\b/i,
    /\badd\s+it\s+to\s+(your\s+)?(vocabulary|dictionary|word\s+list)\b/i,
    /\binclude\s+.*\s+in\s+(your\s+)?(vocabulary|dictionary)\b/i,
    /\b(add|note)\s+.*\s+as\s+a\s+new\s+vocabulary\s+item\b/i,
    // Русские предложения добавить в словарь
    localeWordPattern("добавь\\s+(слово|термин)\\s+в\\s+(свой\\s+)?словарь"),
    localeWordPattern("запиши\\s+.*\\s+в\\s+(свой\\s+)?(словарь|заметки)"),
    localeWordPattern("(внеси|добавь)\\s+.*\\s+в\\s+список\\s+слов"),
    // Испанские предложения добавить в словарь
    localeWordPattern("añade\\s+(la\\s+)?(palabra|término)\\s+a\\s+tu\\s+diccionario"),
    localeWordPattern("pon\\s+.*\\s+en\\s+tu\\s+(lista\\s+de\\s+)?vocabulario"),
    localeWordPattern("(incluye|anota)\\s+.*\\s+en\\s+tu\\s+diccionario"),
] as const;

const PERSONALITY_PATTERNS = [
    // Английские личные комментарии
    /\bI('?m| am)\s+(here|happy|pleased|glad)\s+(to|for)\b/i,
    /\b(wonderful|amazing|excellent|perfect)\s+(job|work|answer)\b/i,
    /\bkeep\s+(up|going)\s+(the\s+)?(good|great)\s+work\b/i,
    /\bI\s+(really|truly|sincerely)\s+(hope|wish|think)\b/i,
    /\b(as\s+a|from)\s+(your|your\s+personal)\s+tutor\b/i,
    // Испанские личные комментарии
    localeWordPattern("(mi|tu)\\s+(tutor|profesor|maestro)"),
    localeWordPattern("(estoy|soy)\\s+(aquí|feliz|content[oa])\\s+(para|de)"),
    localeWordPattern("espero\\s+que"),
    // Русские личные комментарии
    localeWordPattern("(я|твой|тво[йея])\\s+(репетитор|учитель|преподаватель)"),
    localeWordPattern("(надеюсь|желаю|хочу)(сь)?\\s+(\\w+\\s+)?(от\\s+вас|для\\s+вас|вам)"),
    localeWordPattern("я\\s+(здесь|рад[а]?)\\s+(помочь|быть)"),
] as const;

/**
 * Фильтр авторской прозы задания: вырезает предложения с просьбами выполнить задание,
 * оставляя только нейтральное сопровождение. Многоязычное детектирование по паттернам. Пустой результат
 * возвращается пустым: заглушку по локали подставляет sanitizeTutorProse (§ ТЗ-28).
 */
export function stripProseTask(text: string): string {
    const lines = text.split(/\r?\n/);
    const valid: string[] = [];

    for (const line of lines) {
        const sentences = line.split(SENTENCE_BREAK);
        const keep: string[] = [];

        for (const sentence of sentences) {
            const trimmed = sentence.trim();
            const hasTask = PROSE_TASK_PATTERNS.some((pattern) => {
                // Ищем паттерн в предложении, игнорируя знаки препинания на концах
                const cleanedSentence = trimmed.replace(/[.,;:!?]+$/, "");
                return pattern.test(cleanedSentence);
            });
            if (!hasTask) keep.push(trimmed);
        }

        const joined = keep.join(" ").trim();
        if (joined !== "") valid.push(joined);
    }

    return valid.join("\n").trim();
}

/**
 * Фильтр авторских итогов: удаляет подводящие фразы, оставляя суть. Пустой результат возвращается пустым:
 * заглушку по локали подставляет sanitizeTutorProse (§ ТЗ-28).
 */
export function stripSummary(text: string): string {
    const lines = text.split(/\r?\n/);
    const valid: string[] = [];

    for (const line of lines) {
        const sentences = line.split(SENTENCE_BREAK);
        const keep: string[] = [];

        for (const sentence of sentences) {
            const trimmed = sentence.trim();
            const cleanedSentence = trimmed.replace(/[.,;:!?]+$/, "");
            const isSummary = SUMMARY_PHRASES.some((pattern) => pattern.test(cleanedSentence));
            if (!isSummary) keep.push(trimmed);
        }

        const joined = keep.join(" ").trim();
        if (joined !== "") valid.push(joined);
    }

    return valid.join("\n").trim();
}

/**
 * Фильтр словарных предложений: вырезает только предложения добавить слово в словарь,
 * а не вопросы о значении слова. Обработка построчная, как у остальных фильтров прозы: перевод открытой задачи
 * и строка модерации идут отдельными строками и не склеиваются (§ ТЗ-9). Пустой результат возвращается пустым:
 * заглушку по локали подставляет sanitizeTutorProse (§ ТЗ-28).
 */
export function stripDictionaryQuestion(text: string): string {
    const kept: string[] = [];

    for (const line of text.split(/\r?\n/)) {
        const sentences = line.split(SENTENCE_BREAK).filter((sentence) => {
            const trimmed = sentence.trim();
            const cleanedSentence = trimmed.replace(/[.,;:!?]+$/, "");

            return !DICTIONARY_ADDITION_PATTERNS.some((pattern) => pattern.test(cleanedSentence));
        });
        const joined = sentences.join(" ").trim();

        if (joined !== "") kept.push(joined);
    }

    return kept.join("\n").trim();
}

/**
 * Фильтр личных комментариев репетитора: удаляет самопрезентацию и мотивационные клише,
 * оставляя только функциональную обратную связь.
 */
export function stripPersonality(text: string): string {
    const lines = text.split(/\r?\n/);
    const clean: string[] = [];

    for (const line of lines) {
        const sentences = line.split(SENTENCE_BREAK);
        const keep = sentences.filter((sentence) => {
            const trimmed = sentence.trim();
            const cleanedSentence = trimmed.replace(/[.,;:!?]+$/, "");
            return !PERSONALITY_PATTERNS.some((pattern) => pattern.test(cleanedSentence));
        });
        const joined = keep.join(" ").trim();
        if (joined !== "") clean.push(joined);
    }

    const result = clean.join("\n").trim();
    if (result === "") {
        const index = Math.floor(Date.now() / 1000) % NEUTRAL_LINES.length;
        return NEUTRAL_LINES[index] ?? NEUTRAL_LINES[0];
    }

    return result;
}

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

// ARCHITECT: лейблы полей карточек («FollowUp:», «Перевод задания:», «Translation:», «quiz:») — служебный мусор
// модели: строки и предложения, начинающиеся с них, вырезаются из прозы до сохранения и до отдачи (§ ТЗ-9).
const FIELD_LABEL =
    /^(followUp|correctedMessage|quiz|vocabWord|translation|перевод задания|перевод|ответ)\s*:/i;

/**
 * Вырезает предложения, начинающиеся с лейблов полей, по строкам и внутри строки. Пустой результат не отдаётся:
 * ответ без текста недопустим, поэтому тогда возвращается исходный текст (§16.8).
 */
export function stripFieldLabels(text: string): string {
    const kept: string[] = [];

    for (const line of text.split(/\r?\n/)) {
        const sentences = line
            .split(SENTENCE_BREAK)
            .filter((sentence) => !FIELD_LABEL.test(sentence.trim()));
        const joined = sentences.join(" ").trim();

        if (joined !== "") kept.push(joined);
    }

    const cleaned = kept.join("\n").trim();

    return cleaned === "" ? text : cleaned;
}

// Вопросы, команды и заполненные образцы принадлежат заданию, а не реакции.
// Сравниваем по предложениям: одна рамка может включать сцену, инструкцию и пропуск.
const EXTRA_INSTRUCTION =
    /^(?:(?:now|please|next|теперь|давай|ahora)[,:]?\s+)*(?:let['’]s|tell me|ask|say|name|describe|give me|write|complete|fill|try|repeat|imagine|pick|choose|make (?:a|your)|составь|назови|расскажи|выбери|заполни|ответь|повтори|опиши|escribe|dime|completa|elige|cuéntame|vamos a)(?=\s|[.,!:]|$)/iu;
const ANSWER_GAP = /_{2,}/;
const REACTION_BREAK = /(?<=[.!?…])\s+|[\r\n]+/u;

export function tutorReaction(text: string, frames: readonly string[], example: string): string {
    const parts = frames.flatMap((frame) => frame.split(REACTION_BREAK));
    const echoes = new Set([...parts, example].map(normalizeSentence).filter(Boolean));
    const stems = parts
        .filter((part) => ANSWER_GAP.test(part))
        .map((part) => normalizeSentence(part.split(ANSWER_GAP)[0] ?? ""))
        .filter((stem) => stem.split(" ").length >= 2);
    return text
        .split(REACTION_BREAK)
        .map((part) => part.trim())
        .filter((part) => {
            if (
                !part ||
                /[?？¿]/u.test(part) ||
                ANSWER_GAP.test(part) ||
                EXTRA_INSTRUCTION.test(part)
            )
                return false;
            const key = normalizeSentence(part);
            if (!key || echoes.has(key) || stems.some((stem) => key.startsWith(stem + " ")))
                return false;
            return true;
        })
        .join(" ");
}

/**
 * Вырезает из прозы эхо открытой задачи сервера: подпись берётся из самого предложения, а не из карточки.
 * Пустой результат не отдаётся: тогда возвращается исходный текст (§16.8).
 */
export function stripSentenceEcho(text: string, sentence: string): string {
    const signature = normalizeSentence(sentence);
    const kept: string[] = [];

    for (const line of text.split(/\r?\n/)) {
        if (MIXED_WORDS_LINE.test(line)) continue;

        const sentences =
            signature === ""
                ? [line]
                : line
                      .split(SENTENCE_BREAK)
                      .filter((part) => !normalizeSentence(part).includes(signature));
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
    // сервер диффом режет фрагменты правок. Поле обязательное строкой: при значимой ошибке модель возвращает
    // исправленное предложение, пустая строка — только когда ошибок нет или реплика кириллицей (§ ТЗ-22).
    correctedMessage: z.string().trim().max(2000).default(""),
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

/** Событие хода репетитора: что именно случилось на ходу — приоритет задаёт buildStage. */
export const STAGE_TUTOR_EVENTS = [
    "moderation",
    "wrap",
    "greeting",
    "reveal",
    "correction",
    "praise",
    "task",
    "hint",
    "idle",
] as const;
export type StageTutorEvent = (typeof STAGE_TUTOR_EVENTS)[number];

/** Что ждёт сервер от ученика: режим композера и подсказка (voice пока не используется). */
export const STAGE_EXPECTS = ["none", "choice", "gap", "order", "text"] as const;
export type StageExpects = (typeof STAGE_EXPECTS)[number];

/** Прогресс урока: цель и правило, доля пройденного, выученные слова и остаток сообщений. */
export interface StageProgress {
    readonly goal: string;
    readonly rule: string;
    readonly completion: number;
    readonly wordsLearned: number;
    readonly messagesLeft: number | null;
}

const StageProgressSchema = z.strictObject({
    goal: z.string().min(1).max(240),
    rule: z.string().min(1).max(240),
    completion: z.number().min(0).max(1),
    wordsLearned: z.number().int().min(0).max(LESSON_WORD_COUNT),
    messagesLeft: z.number().int().min(0).nullable(),
});

/** Карточка исправления: фрагмент реплики, правило и примеры; id совпадает со спаном аннотации. */
export interface StageCorrectionCard {
    readonly kind: "correction";
    readonly id: string;
    readonly active: boolean;
    readonly fragment: string;
    readonly rule: string;
    readonly examples: readonly string[];
}

// ARCHITECT: верный ответ викторины не сериализуется, пока не раскрыт (§16.6): поля options и answer
// необязательны, поэтому до раскрытия карточка уходит без них, а после — с ответом.
/** Карточка задания-викторины: подпись и варианты; верный ответ появляется только после раскрытия. */
export interface StageQuizCard {
    readonly kind: "quiz";
    readonly id: string;
    readonly active: boolean;
    readonly quizType: "choice" | "gap-fill" | "word-order";
    readonly prompt: string;
    /** Перевод задания на язык объяснений: null — перевода нет. Поле обязательное: сервер шлёт его всегда. */
    readonly translation: string | null;
    readonly options?: readonly { readonly id: string; readonly text: string }[];
    readonly answer?: string;
}

/** Карточка слова: термин и значение; скрытое слово сюда не попадает. */
export interface StageWordCard {
    readonly kind: "word";
    readonly id: string;
    readonly active: boolean;
    readonly term: string;
    readonly meaning: string;
}

/** Сводка урока: частые ошибки, употреблённые слова и счётчики — итоговая карточка без статусов слов. */
export interface StageWrapSummary {
    readonly topErrors: readonly { readonly rule: string; readonly count: number }[];
    readonly producedWords: readonly { readonly word: string; readonly meaning: string }[];
    readonly introduced: number;
    readonly produced: number;
    readonly turns: number;
}

/** Карточка итога: сводка урока — только на итоговом ходу. */
export interface StageWrapCard {
    readonly kind: "wrap";
    readonly id: string;
    readonly active: boolean;
    readonly summary: StageWrapSummary;
}

/** Карточка сцены: размеченное объединение по kind, порядок задаёт buildStage. */
export type StageCard = StageCorrectionCard | StageQuizCard | StageWordCard | StageWrapCard;

const StageCorrectionCardSchema = z.strictObject({
    kind: z.literal("correction"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    fragment: z.string().min(1).max(240),
    rule: z.string().min(1).max(240),
    examples: z.array(z.string().min(1).max(240)).max(3),
});

const StageQuizOptionSchema = z.strictObject({
    id: z.string().min(1).max(8),
    text: z.string().min(1).max(240),
});

// ARCHITECT: translation обязателен: сервер шлёт его всегда, поэтому схема карточки не допускает его отсутствия
// (та же форма — в клиентском зеркале src/lib/lesson-stage/contract.ts, § ТЗ-9).
export const StageQuizCardSchema = z.strictObject({
    kind: z.literal("quiz"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    quizType: z.enum(["choice", "gap-fill", "word-order"]),
    prompt: z.string().min(1).max(300),
    translation: z.string().max(240).nullable(),
    options: z.array(StageQuizOptionSchema).max(4).optional(),
    answer: z.string().min(1).max(300).optional(),
});

const StageWordCardSchema = z.strictObject({
    kind: z.literal("word"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    term: z.string().min(1).max(120),
    meaning: z.string().max(240),
});

const StageWrapSummarySchema = z.strictObject({
    topErrors: z
        .array(
            z.strictObject({
                rule: z.string().min(1).max(240),
                count: z.number().int().min(0).max(99),
            })
        )
        .max(3),
    producedWords: z
        .array(
            z.strictObject({
                word: z.string().min(1).max(64),
                meaning: z.string().min(1).max(240),
            })
        )
        .max(LESSON_WORD_COUNT),
    introduced: z.number().int().min(0).max(LESSON_WORD_COUNT),
    produced: z.number().int().min(0).max(LESSON_WORD_COUNT),
    turns: z.number().int().min(0).max(200),
});

const StageWrapCardSchema = z.strictObject({
    kind: z.literal("wrap"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    summary: StageWrapSummarySchema,
});

const StageCardSchema = z.discriminatedUnion("kind", [
    StageCorrectionCardSchema,
    StageQuizCardSchema,
    StageWordCardSchema,
    StageWrapCardSchema,
]);

/** Спан аннотации: фрагмент реплики ученика, подчёркиваемый на экране, и его карточка разбора. */
export interface StageAnnotationSpan {
    readonly fragment: string;
    readonly correctionId: string;
    readonly start: number;
    readonly end: number;
}

/** Аннотация последней реплики ученика: текст и спаны правок в порядке последовательного поиска. */
export interface StageAnnotation {
    readonly text: string;
    readonly spans: readonly StageAnnotationSpan[];
}

const StageAnnotationSchema = z.strictObject({
    text: z.string().max(2000),
    spans: z
        .array(
            z.strictObject({
                fragment: z.string().min(1).max(240),
                correctionId: z.string().min(1).max(8),
                start: z.number().int().min(0).max(2000),
                end: z.number().int().min(0).max(2000),
            })
        )
        .max(4),
});

/** Контракт сцены урока: событие, ожидание, прогресс, карточки и аннотация — форма, а не содержание. */
export interface StageDto {
    readonly tutorEvent: StageTutorEvent;
    readonly expects: StageExpects;
    readonly progress: StageProgress;
    readonly cards: readonly StageCard[];
    readonly annotation: StageAnnotation | null;
}

// ARCHITECT: схема сцены строгая: неизвестные поля отклоняются, а верный ответ викторины не проходит, пока
// не раскрыт (§16.6, §16.8). Результат buildStage валидируется ею перед отправкой в done.
export const StageDtoSchema = z.strictObject({
    tutorEvent: z.enum(STAGE_TUTOR_EVENTS),
    expects: z.enum(STAGE_EXPECTS),
    progress: StageProgressSchema,
    cards: z.array(StageCardSchema).max(7),
    annotation: StageAnnotationSchema.nullable(),
});

/** Контракт события done: текст ответа, карточки, профиль голоса и usage — ровно то, что клиент кладёт в сообщение. */
export interface ChatDonePayload {
    readonly reply: string;
    /** Задание хода отдельным блоком: рамка без перевода; null — задание ушло карточкой или его нет (§ ТЗ-18). */
    readonly task: string | null;
    /** Перевод задания на язык объяснений: null — перевода нет (английская локаль, B1+ или строки нет). */
    readonly taskTranslation: string | null;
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

// ARCHITECT: код-фенсы — служебный мусор модели: строки ``` и подпись языка («json») не должны попадать в
// ленту ни как проза, ни как текст после вырезания JSON (§16.8). Фильтр применяется первым в обеих точках.
/** Убирает строки код-фенсов и строку языка: ``` и «json»/«JSON» из текста не выходят. */
export function stripCodeFences(text: string): string {
    return text
        .split(/\r?\n/)
        .filter((line) => !/^\s*```/.test(line) && !/^\s*(json|JSON)\s*$/.test(line))
        .join("\n");
}

/** Очистка текста после вырезания JSON: лишние пробелы и пустые строки не остаются в ленте. */
function cleanText(text: string): string {
    return stripCodeFences(text)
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

// ARCHITECT: детерминированные индексы нейтральных строк по локали объяснения: строка берётся на языке ученика,
// а не на английском (§ ТЗ-27).
const NEUTRAL_INDEX_BY_LOCALE: Record<"ru" | "en" | "es", number> = {
    ru: 9, // «Скажи, как бы ты выразил это.» — первая русская строка
    en: 0, // Первая английская строка
    es: 6, // «Déjalo ahí para que lo intentes primero.» — первая испанская строка
};

/**
 * Единая финальная санитизация прозы репетитора: применяет все фильтры по порядку,
 * возвращает очищенные поля и флаги для trace.
 * Фильтрует только разговорную прозу репетитора, не трогает correctedMessage,
 * текст ученика, options, answer, tokens, gaps и example слова.
 */
export function sanitizeTutorProse(
    reply: string,
    followUp: string | null,
    explanationLocale: "ru" | "en" | "es"
): {
    reply: string;
    followUp: string | null;
    sanitizedProse: boolean;
    sanitizedSummary: boolean;
    sanitizedDictionary: boolean;
    sanitizedPersonality: boolean;
} {
    // Исходные значения для отслеживания изменений
    let finalReply = reply;
    let finalFollowUp = followUp;

    // ARCHITECT: первым шагом вырезаются код-фенсы и лейблы полей: служебные подписи модели и строки ``` не
    // попадают ни в сохранённое сообщение, ни в ленту (§ ТЗ-9, § ТЗ-18).
    finalReply = stripFieldLabels(stripCodeFences(finalReply));

    // Запускаем фильтры по порядку и отслеживаем изменения
    const afterProseTask = stripProseTask(finalReply);
    const sanitizedProse = afterProseTask !== finalReply;
    finalReply = afterProseTask;

    const afterSummary = stripSummary(finalReply);
    const sanitizedSummary = afterSummary !== finalReply;
    finalReply = afterSummary;

    const afterDictionary = stripDictionaryQuestion(finalReply);
    const sanitizedDictionary = afterDictionary !== finalReply;
    finalReply = afterDictionary;

    const afterPersonality = stripPersonality(finalReply);
    const sanitizedPersonality = afterPersonality !== finalReply;
    finalReply = afterPersonality;

    // ARCHITECT: пустая после фильтров реплика и заглушка-нейтральная строка заменяются локальной нейтральной
    // строкой: она звучит на языке объяснений ученика, а не на английском (§ ТЗ-27).
    if (finalReply.trim() === "" || NEUTRAL_LINES.some((line) => line === finalReply)) {
        const index = NEUTRAL_INDEX_BY_LOCALE[explanationLocale];
        finalReply = NEUTRAL_LINES[index] ?? NEUTRAL_LINES[0];
    }

    // Применяем фильтры к followUp, если он есть
    if (finalFollowUp) {
        let followUpText = stripFieldLabels(stripCodeFences(finalFollowUp));

        followUpText = stripProseTask(followUpText);
        followUpText = stripSummary(followUpText);
        followUpText = stripDictionaryQuestion(followUpText);
        followUpText = stripPersonality(followUpText);

        // Если followUp стал пустым - устанавливаем в null
        finalFollowUp = followUpText.trim() === "" ? null : followUpText;
    }

    return {
        reply: finalReply,
        followUp: finalFollowUp,
        sanitizedProse,
        sanitizedSummary,
        sanitizedDictionary,
        sanitizedPersonality,
    };
}

/** Потолок входа спасателя: длинный сырой JSON не сканируется целиком — бэктрекинг невозможен (§16.8). */
const SALVAGE_MAX_CHARS = 4000;
/** Ключ исправленного предложения в сыром JSON карточек. */
const SALVAGE_KEY = '"correctedMessage"';
/** Значение ключа как JSON-строка: экранирование учитывается, разбор линейный (без катастрофического бэктрекинга). */
const SALVAGE_VALUE = /^\s*:\s*"((?:[^"\\]|\\.)*)"/;

/**
 * Спасает correctedMessage из сырого JSON карточек: строгий разбор может отбросить блок целиком (лишнее или
 * неверное поле), но исправленное предложение сервер из него достаёт — иначе разбор ошибки терялся бы (§ ТЗ-22).
 * Вход обрезается до 4000 символов, ищется только первое вхождение ключа, поэтому даже большой битый ответ не
 * тормозит ход (§16.8).
 */
export function salvageCorrectedMessage(cardsJson: string | null): string | null {
    if (cardsJson === null) return null;

    const input = cardsJson.slice(0, SALVAGE_MAX_CHARS);
    const at = input.indexOf(SALVAGE_KEY);

    if (at < 0) return null;

    const match = SALVAGE_VALUE.exec(input.slice(at + SALVAGE_KEY.length));

    if (match === null || match[1] === undefined) return null;

    try {
        const value: unknown = JSON.parse(`"${match[1]}"`);

        return typeof value === "string" && value.trim() !== "" ? value : null;
    } catch {
        return null;
    }
}

/** Извлекает независимо валидные correction hints, даже если соседняя карточка отклонит весь payload. */
export function salvageCorrectionHints(cardsJson: string | null, message: string): Correction[] {
    if (cardsJson === null || cardsJson.length > SALVAGE_MAX_CHARS) return [];

    let payload: unknown;

    try {
        payload = JSON.parse(cardsJson);
    } catch {
        return [];
    }

    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return [];

    const rawCorrections = (payload as Record<string, unknown>).corrections;

    if (!Array.isArray(rawCorrections)) return [];

    const valid: Correction[] = [];

    for (const candidate of rawCorrections) {
        const parsed = CorrectionBoundsSchema.safeParse(candidate);

        if (parsed.success) valid.push(parsed.data);
    }

    return keepVerbatimCorrections(valid, message).slice(0, 4);
}
