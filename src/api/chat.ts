// ARCHITECT: транспорт чата: мок-ветка пишет реплику в общее мок-хранилище сессий (поведение до сервера),
// real-ветка читает настоящий SSE-поток POST /api/chat. Адресов и ключей провайдера на клиенте нет: текст
// модели собирает сервер, а карточки приходят уже проверенными его схемой (§16.2, §16.3).
// ARCHITECT: сам fetch живёт в src/api/client.ts (cookie-сессия, CSRF, 401→refresh), поэтому модуль api/*
// сеть не дёргает (§16.13), а поток читается из ответа apiStream.
// ARCHITECT: вывод модели недоверенный и на клиенте (§16.8): кадр done разбирается по полям, чужая форма
// считается обрывом потока, а не данными для рендера.

import { ApiError, apiFetch, apiStream } from "@/api/client";
import { delayMock } from "@/api/mockDelay";
import { appendMessage, getSessionById } from "@/api/sessions";
import { USE_MOCKS } from "@/lib/env";
import { isStageDto } from "@/lib/lesson-stage/contract";
import type { StageDto } from "@/lib/lesson-stage/contract";
import type { EnhancedChatSession } from "@/types/session";

/** Мок-ветка: реплика пользователя попадает в общее мок-хранилище сессий, ответ рисует мок-лента. */
export function sendMessage(sessionId: string, content: string): EnhancedChatSession | undefined {
    const text = content.trim();
    if (!text) return getSessionById(sessionId);

    return appendMessage(sessionId, { role: "user", content: text });
}

/** Правка карточки: дословный фрагмент реплики ученика, правило и примеры к нему. */
export interface ChatCorrection {
    readonly fragment: string;
    readonly rule: string;
    readonly examples: readonly string[];
    /** Вид правки: error — настоящая ошибка (разбор правила), polish — апостроф, регистр, пунктуация. */
    readonly kind: "error" | "polish";
    /** Вид ошибки от сервера: лексика отделена от формы и порядка; старое значение читается как есть. */
    readonly errorType?: "tense" | "form" | "order" | "lexis";
    /** Смещения фрагмента в реплике ученика: сервер их валидирует; нет — старые правки без смещений. */
    readonly start?: number;
    readonly end?: number;
}

/** Вариант квиза: верный ответ входит в карточку — проверку делает клиент, у модели нет инструментов. */
export interface ChatQuizOption {
    readonly id: string;
    readonly text: string;
}

// ARCHITECT: размеченное объединение по type: поля чужого типа на клиенте не читаются, карточка рисуется
// ровно тем компонентом, чей тип пришёл, и форму не угадывает.
export type ChatQuiz =
    | {
          readonly type: "gap-fill";
          readonly prompt: string;
          readonly answer: string;
          /** Перевод задания на язык объяснений: null — перевода нет; перевод рисует карточка (§ ТЗ-9). */
          readonly translation?: string | null;
      }
    | {
          readonly type: "choice";
          readonly prompt: string;
          readonly options: readonly ChatQuizOption[];
          readonly answerId: string;
          readonly translation?: string | null;
      }
    | {
          readonly type: "word-order";
          readonly prompt: string;
          readonly words: readonly string[];
          readonly answer: string;
          readonly translation?: string | null;
      };

/** Слово урока: сервер уже положил его в словарь, карточка только показывает результат. */
export interface ChatVocabWord {
    readonly term: string;
    readonly translation: string;
    readonly context: string;
}

/** Статус слова урока в итоговом блоке: сколько из них ученик уже узнаёт и употребляет. */
export const WORD_STATUSES = ["hidden", "introduced", "recognized", "produced"] as const;

export type WordStatus = (typeof WORD_STATUSES)[number];

/** Слово урока из блока WRAP: значение и статус. Список раскрывает сервер только в итоговом ходу, поэтому
 * раньше этих данных у клиента нет вовсе (§16.6).
 */
export interface ChatWordView {
    readonly word: string;
    readonly meaning: string;
    readonly status: WordStatus;
}

/**
 * Карточка знакомства первого сообщения урока: личность репетитора, урок, сцена и первое задание с примером.
 * Сервер пишет её в payload приветствия один раз; лента рисует карточку вместо пузыря (§ ТЗ-4).
 */
export interface ChatOpening {
    readonly theory?: ChatRuleTheory;
    readonly tutorId: string;
    readonly mode: string;
    readonly goal: string;
    readonly rule: string;
    readonly scene: string;
    readonly task: string;
    readonly example: string;
    /** Перевод задания на язык объяснений: null — ученик читает английский (locale en). */
    readonly translation: string | null;
    readonly traits: readonly string[];
}

export interface ChatRuleTheory {
    readonly explanation: string;
    readonly formula: string;
    readonly examples: readonly string[];
}

const OPENING_KEYS = [
    "tutorId",
    "mode",
    "goal",
    "rule",
    "scene",
    "task",
    "example",
    "translation",
    "traits",
] as const;

/** Активная задача хода: одна за раз. Пока она открыта, следующее задание сервер не выдаёт (§спец. 1). */
export interface ChatPending {
    readonly kind: "quiz" | "open";
    readonly quizType: string | null;
    /** id сообщения с карточкой: по нему уходит ответ викторины отдельным вызовом. */
    readonly messageId: string;
}

/** Тело запроса ответа на викторину: id карточки и выбранный вариант (§спец. 3). */
export interface ChatQuizAnswerInput {
    readonly messageId: string;
    readonly answer: string;
}

/** Ответ сервера на попытку: верность, упрощённый повтор, отпущенное задание и раскрытый верный ответ. */
export interface ChatQuizAnswerResult {
    readonly correct: boolean;
    /** Упрощённый повтор: выбор из двух вариантов, пока попытки не исчерпаны. */
    readonly quiz: ChatQuiz | null;
    /** Отложенная вторая часть хода: приходит после верного ответа или раскрытия. */
    readonly released: string | null;
    /** Верный ответ: раскрывается после исчерпания попыток. */
    readonly reveal: string | null;
    readonly task?: string | null;
    readonly taskTranslation?: string | null;
}

/**
 * Ответ на викторину: отдельный вызов, который не расходует сообщение — ход уже оплачен (§спец. 3).
 * Верность ответа решает сервер, поэтому клиент присылает только выбор ученика и id карточки.
 */
export async function sendQuizAnswer(input: ChatQuizAnswerInput): Promise<ChatQuizAnswerResult> {
    const raw = await apiFetch<unknown>("/chat/quiz-answer", { method: "POST", body: input });
    const record = asRecord(raw);

    if (record === null || typeof record.correct !== "boolean") throw streamFailure();

    return {
        correct: record.correct,
        quiz: record.quiz === null || record.quiz === undefined ? null : readQuiz(record.quiz),
        released: readOptionalString(record.released, 600) || null,
        reveal: readOptionalString(record.reveal, 300) || null,
        ...(record.task !== undefined && { task: readOptionalString(record.task, 600) || null }),
        ...(record.taskTranslation !== undefined && {
            taskTranslation: readOptionalString(record.taskTranslation, 300) || null,
        }),
    };
}

/** Токены, модель и остаток дневной квоты: остаток считает сервер, клиент его не выводит. */
export interface ChatUsage {
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly model: string;
    readonly messagesRemaining: number;
}

/** Контракт события done целиком: текст ответа, карточки, профиль голоса и usage. */
export interface ChatReply {
    readonly tutorId?: string | null;
    readonly reply: string;
    /** Пауза чата за грубость: ISO-время окончания; null — паузы нет (старый сервер). */
    readonly cooldownUntil?: string | null;
    /** Слова урока, уже показанные карточкой, и их общее число: считает сервер, клиент не выводит. */
    readonly wordsIntroduced?: number | null;
    readonly wordsTotal?: number | null;
    /** Слова, употреблённые учеником сами: другой смысл, чем «показано»; null — старый сервер. */
    readonly wordsProduced?: number | null;
    /** Остаток ходов урока: цель и остаток дня, ноль при исчерпанном бюджете; null — старый сервер. */
    readonly turnsLeft?: number | null;
    /** Остаток сообщений дня: null — лимита нет, счётчик не показывается. */
    readonly messagesLeft?: number | null;
    /** Вторая часть хода: следующая активность или вопрос; null — ход из одной части. */
    readonly followUp: string | null;
    /** Задание хода отдельным блоком: рамка без перевода; null — задания нет (§ ТЗ-18). */
    readonly task?: string | null;
    /** Перевод задания на язык объяснений: null — перевода нет (§ ТЗ-18). */
    readonly taskTranslation?: string | null;
    readonly corrections: readonly ChatCorrection[];
    readonly quiz: ChatQuiz | null;
    readonly vocabWord: ChatVocabWord | null;
    /** План урока: null — сервер его не прислал (старая запись) или форма не разобралась. */
    readonly plan: ChatLessonPlan | null;
    /** Сцена хода: серверный StageDto из done; null — сервер её не прислал или форма не разобралась. */
    readonly stage: StageDto | null;
    /** id сохранённого ответа: по нему уходит ответ викторины отдельным вызовом (§спец. 3). */
    readonly messageId: string | null;
    /** Активная задача: null — задание закрыто, следующее придёт очередным ходом. */
    readonly pending: ChatPending | null;
    /** Верный ответ, раскрытый после исчерпания попыток викторины; иначе null. */
    readonly reveal: string | null;
    /** Блок слов итогового хода: пусто — урок ещё идёт, список слов не раскрыт. */
    readonly words: readonly ChatWordView[];
    /** Профиль голоса репетитора: null — сервер его не прислал, озвучки не будет. */
    readonly voiceId: string | null;
    readonly usage: ChatUsage;
}

/**
 * План урока для карточки цели: цель, правило и счётчики. Целевых слов в контракте нет — их не отдаёт и
 * сервер, поэтому утечь в текст до конца урока им неоткуда (§16.6).
 */
export interface ChatLessonPlan {
    readonly goal: string;
    readonly rule: string;
    /** Пройдено этапов, 0..total. */
    readonly step: number;
    readonly total: number;
    readonly wordsDone: number;
    readonly wordsTotal: number;
    readonly completed: boolean;
    /** Урок закрыт: сервер новых ходов не принимает — клиент показывает терминальную панель. */
    readonly closed: boolean;
    /** Этап урока из состояния движка (S0..S6). */
    readonly stage: string;
    /** Тема следующего урока: сервер присылает её только в итоговом блоке; иначе null или поля нет. */
    readonly nextTopic?: string | null;
}

/**
 * Граница урока в одном чате: время начала, закрытие и офер закрепления. Это серверные факты: лента ставит по
 * ним разделитель урока, а панель закрепления — по оферу, а не по догадке о прогрессе (§16.8).
 */
export interface ChatLessonBoundary {
    readonly id: string;
    readonly startedAt: string;
    readonly closed: boolean;
    /** Офер закрепления: урок достиг цели, но ещё ждёт ответа ученика — продлить или закрыть. */
    readonly wrapOffer: boolean;
    readonly goal: string;
    readonly rule: string;
}

// ARCHITECT: ответ на задание уходит отдельным вызовом (/chat/quiz-answer), а не вместе со следующим
// сообщением: так вторая часть хода приходит сразу после ответа, а не после новой реплики (§спец. 3).
/** Тело запроса: два поля контракта POST /api/chat — userId, уровень и квота не отправляются (§16.2). */
export interface ChatRequestInput {
    readonly sessionId: string;
    readonly message: string;
}

/**
 * Состояние задания из payload сообщения: после перезагрузки ленты видно, что ответ уже дан, и повторное
 * прохождение невозможно (§спец. 9).
 */
export interface ChatQuizState {
    readonly answered: boolean;
    readonly selected: string | null;
    readonly correct: boolean;
    readonly revealed: boolean;
    /** Меняется при получении нового упрощённого варианта и сбрасывает ввод карточки. */
    readonly retryCount?: number;
}

export interface ChatStreamHandlers {
    /** Приёмник дельт: текст печатается по мере прихода, а не после завершения потока. */
    readonly onDelta: (text: string) => void;
    /** Отмена: уход со страницы или повторная отправка. */
    readonly signal: AbortSignal;
}

/** Значение SSE-кадра: имя события и склеенные строки data. */
interface SseFrame {
    readonly event: string;
    readonly data: string;
}

const FRAME_SEPARATOR = "\n\n";
// ARCHITECT: наружу уходит только признак обрыва: внутренности шлюза в текст ошибки не попадают (§16.7).
const STREAM_FAILED = "CHAT_STREAM_FAILED";

function streamFailure(): ApiError {
    return new ApiError(500, STREAM_FAILED);
}

function parseJson(raw: string): unknown {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function parseFrame(raw: string): SseFrame | null {
    let event = "";
    const data: string[] = [];

    for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice("event:".length).trim();
        else if (line.startsWith("data:")) data.push(line.slice("data:".length).trim());
    }

    return event === "" || data.length === 0 ? null : { event, data: data.join("\n") };
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function readString(value: unknown, max: number): string | null {
    return typeof value === "string" && value.length > 0 && value.length <= max ? value : null;
}

/** Необязательная строка карточки: отсутствие поля и пустая строка значат одно — текста нет. */
function readOptionalString(value: unknown, max: number): string | null {
    if (value === undefined) return "";
    return typeof value === "string" && value.length <= max ? value : null;
}

function readCount(value: unknown): number | null {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function readStringList(value: unknown, max: number, limit: number): string[] | null {
    if (!Array.isArray(value) || value.length > limit) return null;

    const items: string[] = [];

    for (const item of value) {
        const text = readString(item, max);
        if (text === null) return null;
        items.push(text);
    }

    return items;
}

function readCorrection(value: unknown): ChatCorrection | null {
    const record = asRecord(value);
    if (record === null) return null;

    const fragment = readString(record.fragment, 240);
    const rule = readString(record.rule, 240);
    const examples = readStringList(record.examples, 240, 3);

    if (fragment === null || rule === null || examples === null) return null;

    // ARCHITECT: вид правки — недоверенная строка: неизвестное значение считается значимой ошибкой, поэтому
    // подчёркивание и карточка правила не пропадают из-за опечатки модели.
    const kind = record.kind === "polish" ? "polish" : "error";
    // ARCHITECT: вид ошибки тоже недоверенный: чужая строка не ставится вовсе, а старое значение читается как
    // есть — история не переписывается (§ ТЗ-10).
    const errorType =
        record.errorType === "tense" ||
        record.errorType === "form" ||
        record.errorType === "order" ||
        record.errorType === "lexis"
            ? record.errorType
            : undefined;

    return { fragment, rule, examples, kind, errorType };
}

function readQuizOptions(value: unknown): ChatQuizOption[] | null {
    if (!Array.isArray(value) || value.length < 2 || value.length > 4) return null;

    const options: ChatQuizOption[] = [];

    for (const item of value) {
        const record = asRecord(item);
        const id = record === null ? null : readString(record.id, 8);
        const text = record === null ? null : readString(record.text, 240);

        if (id === null || text === null) return null;
        options.push({ id, text });
    }

    return options;
}

function readQuiz(value: unknown): ChatQuiz | null {
    const record = asRecord(value);
    if (record === null) return null;

    const prompt = readString(record.prompt, 300);
    if (prompt === null) return null;

    // ARCHITECT: перевод задания необязателен: без него поле не ставится вовсе, а карточка рисует текст
    // задания (§ ТЗ-9).
    const translation = readOptionalString(record.translation, 240) || null;

    if (record.type === "gap-fill") {
        const answer = readString(record.answer, 120);

        if (answer === null) return null;

        const quiz = { type: "gap-fill" as const, prompt, answer };

        return translation === null ? quiz : { ...quiz, translation };
    }

    if (record.type === "choice") {
        const options = readQuizOptions(record.options);
        const answerId = readString(record.answerId, 8);
        if (options === null || answerId === null) return null;

        const quiz = { type: "choice" as const, prompt, options, answerId };

        return translation === null ? quiz : { ...quiz, translation };
    }

    if (record.type === "word-order") {
        const words = readStringList(record.words, 60, 12);
        const answer = readString(record.answer, 300);
        if (words === null || words.length < 2 || answer === null) return null;

        const quiz = { type: "word-order" as const, prompt, words, answer };

        return translation === null ? quiz : { ...quiz, translation };
    }

    return null;
}

function readVocabWord(value: unknown): ChatVocabWord | null {
    const record = asRecord(value);
    if (record === null) return null;

    const term = readString(record.term, 120);
    const translation = readOptionalString(record.translation, 240);
    const context = readOptionalString(record.context, 500);

    if (term === null || translation === null || context === null) return null;

    return { term, translation, context };
}

// ARCHITECT: статус слова — недоверенная строка: неизвестное значение считает слово только что показанным,
// поэтому итоговый блок не соврёт о прогрессе (§16.8).
function readWordStatus(value: unknown): WordStatus {
    return WORD_STATUSES.find((status) => status === value) ?? "introduced";
}

/** Блок слов итогового хода: null — форма чужая, тогда блока нет вовсе. */
function readWords(value: unknown): ChatWordView[] | null {
    if (value === undefined || value === null) return [];

    if (!Array.isArray(value) || value.length > WORD_STATUSES.length + 2) return null;

    const words: ChatWordView[] = [];

    for (const item of value) {
        const record = asRecord(item);
        const word = record === null ? null : readString(record.word, 64);
        const meaning = record === null ? null : readOptionalString(record.meaning, 240);

        if (word === null || meaning === null) return null;

        words.push({ word, meaning, status: readWordStatus(record?.status) });
    }

    return words;
}

/** Время сообщения: сервер присылает ISO-строку, лента сравнивает метки числом. */
function readTimestamp(value: unknown): number {
    if (typeof value !== "string") return 0;

    const parsed = Date.parse(value);

    return Number.isFinite(parsed) ? parsed : 0;
}

function readUsage(value: unknown): ChatUsage | null {
    const record = asRecord(value);
    if (record === null) return null;

    const promptTokens = readCount(record.promptTokens);
    const completionTokens = readCount(record.completionTokens);
    const messagesRemaining = readCount(record.messagesRemaining);
    const model = readString(record.model, 120);

    if (promptTokens === null || completionTokens === null || messagesRemaining === null)
        return null;
    if (model === null) return null;

    return { promptTokens, completionTokens, model, messagesRemaining };
}

function readCorrections(value: unknown): ChatCorrection[] | null {
    if (!Array.isArray(value) || value.length > 4) return null;

    const corrections: ChatCorrection[] = [];

    for (const item of value) {
        const correction = readCorrection(item);
        if (correction === null) return null;
        corrections.push(correction);
    }

    return corrections;
}

// ARCHITECT: план — данные сервера, но и их форма проверяется по полям: чужая форма теряет карточку цели, а
// не ломает ленту целиком (§16.8).
function readPlan(value: unknown): ChatLessonPlan | null {
    const record = asRecord(value);
    if (record === null) return null;

    const goal = readString(record.goal, 300);
    const rule = readString(record.rule, 300);
    const step = readCount(record.step);
    const total = readCount(record.total);
    const wordsDone = readCount(record.wordsDone);
    const wordsTotal = readCount(record.wordsTotal);

    if (goal === null || rule === null) return null;
    if (step === null || total === null || wordsDone === null || wordsTotal === null) return null;
    // ARCHITECT: этап за пределами плана и пустой план — испорченные данные: прогресс нельзя показать честно.
    if (total === 0 || step > total || wordsDone > wordsTotal) return null;

    return {
        goal,
        rule,
        step,
        total,
        wordsDone,
        wordsTotal,
        completed: record.completed === true,
        // ARCHITECT: закрытие и этап приходят от сервера: старое DTO без полей читается как «урок открыт»,
        // поэтому клиент не выводит терминальное состояние сам (§16.8).
        closed: record.closed === true,
        stage: readString(record.stage, 8) ?? "S0",
        // ARCHITECT: тема следующего урока приходит только в закрытом уроке: старое DTO без поля читается как
        // «темы нет», поэтому клиент ничего не додумывает (§16.8).
        nextTopic: readString(record.nextTopic, 300),
    };
}

// ARCHITECT: задача хода — данные сервера: чужая форма значит «задачи нет», а не битый ответ (§16.8).
function readPending(value: unknown): ChatPending | null {
    const record = asRecord(value);
    if (record === null) return null;

    const kind = record.kind === "quiz" || record.kind === "open" ? record.kind : null;
    const messageId = readString(record.messageId, 64);
    const quizType = readOptionalString(record.quizType, 32) || null;

    return kind === null || messageId === null ? null : { kind, quizType, messageId };
}

/** Разбор события done: чужая форма — null, то есть битый ответ, а не карточки для рендера. */
function readReply(value: unknown): ChatReply | null {
    const record = asRecord(value);
    if (record === null) return null;

    const reply = typeof record.reply === "string" ? record.reply : null;
    const usage = readUsage(record.usage);
    const corrections = readCorrections(record.corrections);
    const quiz = record.quiz === null ? null : readQuiz(record.quiz);
    const vocabWord = record.vocabWord === null ? null : readVocabWord(record.vocabWord);
    // ARCHITECT: вторая часть — best-effort, как карточки: чужая форма значит «второй части нет», а не битый
    // ответ, поэтому текст репетитора остаётся читаемым.
    const followUp =
        typeof record.followUp === "string" &&
        record.followUp.length <= 600 &&
        record.followUp !== ""
            ? record.followUp
            : null;
    // ARCHITECT: задание и перевод — необязательные поля ответа: старый сервер их не присылает, и тогда блок
    // задания не рисуется, а проза репетитора остаётся читаемой (§16.8, § ТЗ-18).
    const task = readOptionalString(record.task, 600) || null;
    const taskTranslation = readOptionalString(record.taskTranslation, 300) || null;
    // ARCHITECT: профиль голоса необязателен: ответ старого сервера приходит без него — тогда кнопки озвучки
    // нет, а текст реплики остаётся читаемым.
    const voiceId = readOptionalString(record.voiceId, 32);

    if (reply === null || usage === null || corrections === null) return null;
    if (voiceId === null) return null;
    if (record.quiz !== null && quiz === null) return null;
    if (record.vocabWord !== null && vocabWord === null) return null;

    return {
        reply,
        followUp,
        task,
        taskTranslation,
        corrections,
        quiz,
        vocabWord,
        plan: record.plan === undefined ? null : readPlan(record.plan),
        // ARCHITECT: сцена — недоверенный кадр сервера: чужая форма читается как «сцены нет», а не как битый
        // ответ, поэтому текст реплики и карточки остаются читаемыми (§16.8).
        stage: isStageDto(record.stage) ? record.stage : null,
        // ARCHITECT: id ответа и задача — данные сервера: их форма проверяется, а чужая значит «нет данных»,
        // поэтому текст репетитора и карточки остаются читаемыми (§16.8).
        messageId: readString(record.messageId, 64),
        pending: record.pending === undefined ? null : readPending(record.pending),
        reveal: readOptionalString(record.reveal, 300) || null,
        // ARCHITECT: блок слов итогового хода — данные сервера, но форма проверяется: чужая форма значит
        // «блока нет», а не битый ответ: подводка репетитора остаётся читаемой (§16.8).
        words: readWords(record.words) ?? [],
        tutorId: readString(record.tutorId, 64),
        voiceId: voiceId === "" ? null : voiceId,
        usage,
        // ARCHITECT: поля паузы и счётчиков необязательны: старый сервер их не присылает, и тогда клиент
        // ничего не показывает, а не считает числа сам (§16.8).
        cooldownUntil: readString(record.cooldownUntil, 64),
        wordsIntroduced: readCount(record.wordsIntroduced),
        wordsTotal: readCount(record.wordsTotal),
        // ARCHITECT: честные счётчики урока: «употреблено» и «ходов осталось» — отдельные смыслы, старому
        // серверу без полей соответствует null, и клиент их не додумывает (§16.8).
        wordsProduced: readCount(record.wordsProduced),
        turnsLeft: readCount(record.turnsLeft),
        messagesLeft: readCount(record.messagesLeft),
    };
}

/** Карточки ответа: правки, квиз и слово урока — ровно те три блока, что уходят событием done. */
export interface ChatCards {
    readonly corrections: readonly ChatCorrection[];
    readonly quiz: ChatQuiz | null;
    readonly vocabWord: ChatVocabWord | null;
}

/** Сообщение истории: роль, текст и карточки ответа (у реплики ученика карточек нет). */
export interface ChatHistoryMessage {
    readonly tutorId?: string | null;
    readonly id: string;
    readonly role: "user" | "assistant";
    readonly content: string;
    readonly cards: ChatCards | null;
    /** Профиль голоса из payload ответа: null — запись без него (сохранена до появления озвучки). */
    readonly voiceId: string | null;
    /** Задание хода отдельным блоком: рамка без перевода; null — задания в записи нет (§ ТЗ-18). */
    readonly task: string | null;
    /** Перевод задания: null — перевода нет (§ ТЗ-18). */
    readonly taskTranslation: string | null;
    /** Время сообщения: по нему лента собирает группы (§спец. 1). */
    readonly createdAt: number;
    /** Блок слов итогового хода: пусто — урок ещё идёт. */
    readonly words: readonly ChatWordView[];
    /** Карточка знакомства первого сообщения: null — обычный пузырь или старая запись. */
    readonly opening: ChatOpening | null;
    /** Состояние задания: null — задания в сообщении не было или ответа ещё нет. */
    readonly quizState: ChatQuizState | null;
}

// ARCHITECT: payload строки писал наш роутер, но источник карточек — модель, то есть недоверенный вывод (§16.8):
// карточки разбираются теми же читателями, что и событие done. Битые карточки отбрасываются — текст реплики
// важнее, и одна испорченная строка не должна прятать весь диалог.
function readStoredCards(payload: unknown): ChatCards | null {
    const record = asRecord(payload);
    const cards = record === null ? null : asRecord(record.cards);

    if (cards === null) return null;

    const corrections = readCorrections(cards.corrections);

    if (corrections === null) return null;

    const quiz = cards.quiz === null || cards.quiz === undefined ? null : readQuiz(cards.quiz);
    const vocabWord =
        cards.vocabWord === null || cards.vocabWord === undefined
            ? null
            : readVocabWord(cards.vocabWord);

    return { corrections, quiz, vocabWord };
}

// ARCHITECT: профиль голоса лежит в payload рядом с карточками: у записей, сохранённых до появления озвучки,
// поля нет — тогда кнопки у реплики не будет, а текст остаётся читаемым.
function readStoredTutorId(payload: unknown): string | null {
    const record = asRecord(payload);
    if (record === null) return null;
    return readString(record.tutorId, 64) ?? readStoredOpening(payload)?.tutorId ?? null;
}

function readStoredVoiceId(payload: unknown): string | null {
    const record = asRecord(payload);
    const voiceId = record === null ? null : readOptionalString(record.voiceId, 32);

    return voiceId === null || voiceId === "" ? null : voiceId;
}

// ARCHITECT: блок слов итогового хода сохраняется рядом с карточками: после перезагрузки ленты итог урока
// остаётся читаемым, а не пропадает вместе с живым потоком.
function readStoredWords(payload: unknown): ChatWordView[] {
    const record = asRecord(payload);

    return record === null ? [] : (readWords(record.words) ?? []);
}

// ARCHITECT: задание и перевод лежат в payload рядом с карточками: после перезагрузки блок задания и кнопка
// перевода восстанавливаются тем же payload (§ ТЗ-18).
function readStoredTask(payload: unknown): {
    readonly task: string | null;
    readonly taskTranslation: string | null;
} {
    const record = asRecord(payload);

    if (record === null) return { task: null, taskTranslation: null };

    return {
        task: readOptionalString(record.task, 600) || null,
        taskTranslation: readOptionalString(record.taskTranslation, 300) || null,
    };
}

// ARCHITECT: opening — данные сервера, но и они проверяются strict-схемой вручную: ровно девять полей, чужая
// форма или лишний ключ читаются как «карточки нет», а лента не ломается (§16.8).
/** Карточка знакомства из payload: null — формы нет, она битая или написана старой версией сервера. */
function readOpening(value: unknown): ChatOpening | null {
    const record = asRecord(value);

    if (record === null) return null;

    const keys = Object.keys(record);

    if (
        keys.some((key) => key !== "theory" && !OPENING_KEYS.some((allowed) => allowed === key)) ||
        !OPENING_KEYS.every((key) => key in record)
    )
        return null;

    const tutorId = readString(record.tutorId, 64);
    const mode = readString(record.mode, 64);
    const goal = readString(record.goal, 400);
    const rule = readString(record.rule, 400);
    const scene = readString(record.scene, 400);
    const task = readString(record.task, 300);
    const rawTranslation = record.translation;
    const translation = rawTranslation === null ? null : readString(rawTranslation, 300);
    const traits = readStringList(record.traits, 64, 3);

    // ARCHITECT: example — недоверенный кадр: пустая строка и отсутствие ключа читаются как «примера нет», но
    // нестроковый не-null тип (число, объект) отвергает карточку целиком, а не приводится к пустой строке (§16.8).
    const raw = record.example;
    const example = raw === undefined || raw === null ? "" : readOptionalString(raw, 300);

    if (tutorId === null || mode === null || goal === null || rule === null) return null;
    if (example === null) return null;
    if (scene === null || task === null) return null;
    if (translation === null && rawTranslation !== null) return null;
    if (traits === null || traits.length < 2) return null;

    let theory: ChatRuleTheory | undefined;
    if (record.theory !== undefined) {
        const data = asRecord(record.theory);
        if (data === null || Object.keys(data).length !== 3) return null;
        const explanation = readString(data.explanation, 900);
        const formula = readString(data.formula, 300);
        const examples = readStringList(data.examples, 300, 4);
        if (explanation === null || formula === null || examples === null || examples.length === 0)
            return null;
        theory = { explanation, formula, examples };
    }
    return {
        tutorId,
        mode,
        goal,
        rule,
        scene,
        task,
        example,
        translation,
        traits,
        ...(theory === undefined ? {} : { theory }),
    };
}

/** Карточка знакомства из payload сообщения: чужая форма — null, пузырь остаётся текстом. */
function readStoredOpening(payload: unknown): ChatOpening | null {
    const record = asRecord(payload);

    return record === null ? null : readOpening(record.opening);
}

// ARCHITECT: состояние задания читается из payload теми же полями, что пишет сервер, но без счётчика попыток:
// битая форма значит «ответа не было», и карточка остаётся проходимой (§16.8).
function readStoredQuizState(payload: unknown): ChatQuizState | null {
    const record = asRecord(payload);
    const state = record === null ? null : asRecord(record.quizState);

    if (state === null || typeof state.answered !== "boolean") return null;

    const selected = readOptionalString(state.selected, 300);

    return {
        answered: state.answered,
        selected: selected === "" ? null : selected,
        correct: state.correct === true,
        revealed: state.revealed === true,
    };
}

/** Строка конверта истории: форма недоверенная, поэтому каждое поле читается отдельно. */
function readHistoryMessage(value: unknown): ChatHistoryMessage | null {
    const record = asRecord(value);

    if (record === null) return null;

    const id = readString(record.id, 64);
    const role = record.role === "user" || record.role === "assistant" ? record.role : null;
    const content = typeof record.content === "string" ? record.content : null;

    if (id === null || role === null || content === null) return null;

    const storedTask =
        role === "assistant"
            ? readStoredTask(record.payload)
            : { task: null, taskTranslation: null };

    return {
        id,
        role,
        content,
        cards: role === "assistant" ? readStoredCards(record.payload) : null,
        tutorId: role === "assistant" ? readStoredTutorId(record.payload) : null,
        voiceId: role === "assistant" ? readStoredVoiceId(record.payload) : null,
        task: storedTask.task,
        taskTranslation: storedTask.taskTranslation,
        // ARCHITECT: время сохраняется для группировки: по нему лента решает, где кончается группа (§спец. 1).
        createdAt: readTimestamp(record.createdAt),
        words: role === "assistant" ? readStoredWords(record.payload) : [],
        // ARCHITECT: карточка знакомства приходит из payload приветствия: лента рисует её вместо пузыря.
        opening: role === "assistant" ? readStoredOpening(record.payload) : null,
        // ARCHITECT: состояние задания переживает перезагрузку: по нему карточка запирается (§спец. 9).
        quizState: role === "assistant" ? readStoredQuizState(record.payload) : null,
    };
}

/** Строка урока из конверта истории: чужая форма строки отбрасывается, остальные границы остаются. */
function readLessonBoundary(value: unknown): ChatLessonBoundary | null {
    const record = asRecord(value);

    if (record === null) return null;

    const id = readString(record.id, 64);
    const startedAt = readString(record.startedAt, 64);

    if (id === null || startedAt === null) return null;

    return {
        id,
        startedAt,
        closed: record.closed === true,
        // ARCHITECT: офер — факт сервера: чужая форма читается как «офера нет», и клиент не выводит его сам.
        wrapOffer: record.wrapOffer === true,
        goal: readOptionalString(record.goal, 300) ?? "",
        rule: readOptionalString(record.rule, 300) ?? "",
    };
}

/** Уроки сессии: отсутствие поля (старый сервер) — пустой список, битые строки пропускаются. */
function readLessons(value: unknown): ChatLessonBoundary[] {
    if (value === undefined || value === null || !Array.isArray(value)) return [];

    const lessons: ChatLessonBoundary[] = [];

    for (const item of value) {
        const lesson = readLessonBoundary(item);
        if (lesson !== null) lessons.push(lesson);
    }

    return lessons;
}

/** История сессии: сообщения, план текущего урока и срок паузы за грубость. */
export interface ChatHistory {
    readonly stage?: StageDto | null;
    readonly pending?: ChatPending | null;
    readonly messages: readonly ChatHistoryMessage[];
    readonly plan: ChatLessonPlan | null;
    /**
     * Пауза чата за грубость: ISO-время окончания, null — паузы нет (старый сервер или чистая история).
     * Клиент не считает её сам: срок ставит сервер, поэтому пауза переживает перезагрузку ленты.
     */
    readonly cooldownUntil: string | null;
    /** Слова урока, уже показанные карточкой, и их общее число: считает сервер. */
    readonly wordsIntroduced: number | null;
    readonly wordsTotal: number | null;
    /** Слова, употреблённые учеником сами: отдельный счётчик от «показано». */
    readonly wordsProduced: number | null;
    /** Остаток ходов урока: цель и остаток дня; ноль — бюджет исчерпан. */
    readonly turnsLeft: number | null;
    /** Остаток сообщений дня: null — лимита нет, счётчик не показывается. */
    readonly messagesLeft: number | null;
    /** Строки уроков по возрастанию времени: у старого сервера поля нет — читается как пустой список. */
    readonly lessons: readonly ChatLessonBoundary[];
}

/** Мок-карточка знакомства: та же структура, что пишет сервер в payload приветствия (§ ТЗ-4). */
const MOCK_OPENING: ChatOpening = {
    tutorId: "miya",
    mode: "Разговор",
    goal: "speak about your day in three connected sentences",
    rule: "Present Simple for habits and routines",
    scene: "аэропорт: стойка регистрации, задержанный рейс, разговор у выхода",
    task: "I usually ___.",
    example: "I usually walk to work.",
    translation: "Обычно я хожу на работу пешком.",
    traits: ["отзывчивая", "мягкая", "замечает мелочи"],
};

// ARCHITECT: история читается cookie-сессией через apiFetch (CSRF GET-у не нужен, 401 обновляется транспортом).
// Чужая и несуществующая сессия отвечают 404: для ленты это «диалог не найден», и хук показывает полосу ошибки.
export async function fetchChatHistory(sessionId: string): Promise<ChatHistory> {
    // ARCHITECT: мок-ветка сети не касается: у мок-ленты границ уроков нет — офер и разделители не рисуются.
    if (USE_MOCKS) {
        await delayMock();

        return {
            messages: [
                {
                    id: "mock-opening",
                    role: "assistant",
                    content: MOCK_OPENING.task,
                    cards: null,
                    voiceId: null,
                    task: null,
                    taskTranslation: null,
                    createdAt: Date.now(),
                    words: [],
                    opening: MOCK_OPENING,
                    quizState: null,
                },
            ],
            plan: null,
            cooldownUntil: null,
            wordsIntroduced: null,
            wordsTotal: null,
            // ARCHITECT: у мок-ленты нет серверных счётчиков: «употреблено» — ноль, ходов — null.
            wordsProduced: 0,
            turnsLeft: null,
            messagesLeft: null,
            lessons: [],
        };
    }

    const {
        messages,
        plan,
        stage,
        pending,
        cooldownUntil,
        wordsIntroduced,
        wordsTotal,
        wordsProduced,
        turnsLeft,
        messagesLeft,
        lessons,
    } = await apiFetch<{
        readonly messages: readonly unknown[];
        readonly plan?: unknown;
        readonly stage?: unknown;
        readonly pending?: unknown;
        readonly cooldownUntil?: unknown;
        readonly wordsIntroduced?: unknown;
        readonly wordsTotal?: unknown;
        readonly wordsProduced?: unknown;
        readonly turnsLeft?: unknown;
        readonly messagesLeft?: unknown;
        readonly lessons?: unknown;
    }>(`/chat/history?sessionId=${encodeURIComponent(sessionId)}`);

    if (!Array.isArray(messages)) throw new ApiError(500, STREAM_FAILED);

    const history: ChatHistoryMessage[] = [];

    for (const message of messages) {
        const read = readHistoryMessage(message);
        if (read === null) continue;
        history.push(read);
    }

    // ARCHITECT: план необязателен: сервер без плана (старая версия) просто не рисует карточку цели.
    return {
        messages: history,
        plan: plan === undefined ? null : readPlan(plan),
        stage: isStageDto(stage) ? stage : null,
        ...(pending !== undefined && { pending: readPending(pending) }),
        // ARCHITECT: срок паузы — данные сервера: чужая форма (не строка) читается как «паузы нет» (§16.8).
        cooldownUntil: readString(cooldownUntil, 64),
        // ARCHITECT: счётчики шапки тоже серверные: старая запись без них читается как «данных нет».
        wordsIntroduced: readCount(wordsIntroduced),
        wordsTotal: readCount(wordsTotal),
        wordsProduced: readCount(wordsProduced),
        turnsLeft: readCount(turnsLeft),
        messagesLeft: readCount(messagesLeft),
        // ARCHITECT: строки уроков — аддитивное поле конверта: старый сервер его не прислал, и границ нет.
        lessons: readLessons(lessons),
    };
}

/** Мок-план старта и продления: сеть не поднимается, значения — как у первого урока. */
const MOCK_LESSON_PLAN: ChatLessonPlan = {
    goal: "speak about your day in three connected sentences",
    rule: "Present Simple for habits and routines",
    step: 0,
    total: 6,
    wordsDone: 0,
    wordsTotal: 5,
    completed: false,
    closed: false,
    stage: "S2",
};

/** Ответ старта урока: конверт {sessionId, lessonId, plan} не покидает модуль, наружу уходит DTO. */
export interface ChatLessonStarted {
    readonly lessonId: string;
    readonly plan: ChatLessonPlan;
}

/**
 * Новый урок в том же чате: можно ли его начать, решает сервер (закрытый урок или достигнутая цель), он же пишет
 * приветствие и первое задание. Клиент присылает только id своей сессии (§16.2).
 */
export async function startLesson(sessionId: string): Promise<ChatLessonStarted> {
    // ARCHITECT: мок-ветка не ходит в сеть: новый id и локальный план — поведение мока до сервера.
    if (USE_MOCKS) {
        await delayMock();

        return { lessonId: crypto.randomUUID(), plan: MOCK_LESSON_PLAN };
    }

    const record = asRecord(
        await apiFetch<unknown>("/chat/lesson", { method: "POST", body: { sessionId } })
    );
    const lessonId = record === null ? null : readString(record.lessonId, 64);
    const plan = record === null ? null : readPlan(record.plan);

    if (lessonId === null || plan === null) throw streamFailure();

    return { lessonId, plan };
}

/**
 * Читает SSE-поток чата до события done: дельты уходят в onDelta, а текст, карточки и usage возвращаются
 * целиком. Обрыв потока, кадр error и битый done одинаково значат неудачу — ApiError: хук удаляет частичный
 * ответ и предлагает повтор (§16.8).
 */
export async function streamChatReply(
    input: ChatRequestInput,
    handlers: ChatStreamHandlers
): Promise<ChatReply> {
    const response = await apiStream("/chat", {
        method: "POST",
        body: input,
        signal: handlers.signal,
    });
    const body = response.body;

    if (body === null) throw streamFailure();

    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let reply: ChatReply | null = null;

    for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;

        buffer += decoder.decode(chunk.value, { stream: true });

        let at = buffer.indexOf(FRAME_SEPARATOR);

        while (at >= 0) {
            const frame = parseFrame(buffer.slice(0, at));
            buffer = buffer.slice(at + FRAME_SEPARATOR.length);
            at = buffer.indexOf(FRAME_SEPARATOR);

            if (frame === null) continue;

            if (frame.event === "delta") {
                const text = asRecord(parseJson(frame.data))?.text;
                if (typeof text === "string" && text !== "") handlers.onDelta(text);
                continue;
            }

            if (frame.event === "done") {
                const parsed = readReply(parseJson(frame.data));
                if (parsed === null) throw streamFailure();
                reply = parsed;
                continue;
            }

            if (frame.event === "error") {
                const code = asRecord(parseJson(frame.data))?.code;
                if (typeof code !== "string" || !code) throw streamFailure();
                throw new ApiError(500, STREAM_FAILED, { code });
            }
        }
    }

    // ARCHITECT: поток без события done — обрыв: частичный текст ответом не считается.
    if (reply === null) throw streamFailure();

    return reply;
}
