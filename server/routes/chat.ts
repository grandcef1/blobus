import { classroom } from "./practice.ts";
import { ExerciseAction } from "../learning/v2/cafe-public.ts";
import { withQuizTranslation } from "../chat/quizTranslation.ts";
// ARCHITECT: роутер чата — единственный вход модели: сообщение принимается только от владельца сессии,
// уровень берётся из placement_results, квота — из entitlements, а карточки и usage пишутся в
// messages.payload. Клиент не присылает ни userId, ни уровень, ни план, ни персонажа (§16.2).
// ARCHITECT: вывод модели недоверенный: JSON карточек проверяется схемой (chat/contract.ts) и никогда не
// исполняется; при битом ответе квота возвращается, а сообщения не сохраняются (§16.8, §16.14).
import { quizContinuation, revealContinuation } from "../chat/practice.ts";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";

import { createOpenRouterClient } from "../ai/openrouter.ts";
import type { AiClient, AiReply } from "../ai/openrouter.ts";
import {
    createInMemoryTokenCache,
    requireVerifiedUser,
    verifiedAccessToken,
    verifiedUserId,
} from "../auth.ts";
import {
    ChatCardsSchema,
    ChatRequestSchema,
    QuizAnswerRequestSchema,
    StageDtoSchema,
    extractCardsFromText,
    resolveCards,
    salvageCorrectedMessage,
    salvageCorrectionHints,
    stripCardsMarker,
    stripFieldLabels,
    tutorReaction,
    NEUTRAL_LINES,
    withoutTaskEcho,
    sanitizeTutorProse,
} from "../chat/contract.ts";
import type {
    ChatCards,
    ChatDonePayload,
    PendingTaskView,
    Quiz,
    QuizAnswerPayload,
    VocabWord,
    StageDto,
} from "../chat/contract.ts";
import {
    activityAt,
    advancePlan,
    buildLessonPlan,
    modeOf,
    perkFor,
    toLessonPlanDto,
} from "../chat/lessonPlan.ts";
import type { LessonLevel, LessonPlan, PlanLocale } from "../chat/lessonPlan.ts";
import { loadRoadmap, loadRoadmapLessons, nextTopicAfter } from "../chat/roadmap.ts";
import { AUTO_WORD_STOP_LIST } from "../chat/lessonCatalog.ts";
import { buildLessonGreeting, buildOpening } from "../chat/greeting.ts";
import { buildCorrections, patternOf } from "../chat/corrections.ts";
import {
    LESSON_REV_COLUMN,
    MONTHLY_TOKEN_BUDGET,
    applyTurn,
    buildLessonState,
    buildStage,
    bumpTaskAttempts,
    closeTask,
    correctionTrace,
    fallbackWordCard,
    lessonTurnsLeft,
    nextQuizType,
    normalizeSentence,
    openTaskText,
    openTaskTranslation,
    patternQuiz,
    producedWordIn,
    wasIntroduced,
    producedWordViews,
    quizSentenceOf,
    quizTrace,
    quizWordIn,
    readLessonDocument,
    recordQuizOutcome,
    resolveLessonQuiz,
    rotationAfter,
    stateRevFilter,
    turnDirectives,
    turnsLeftFor,
    verifyQuizAnswer,
    withPendingTask,
    wordInText,
} from "../chat/lessonState.ts";
import type {
    LessonState,
    LessonWordView,
    PendingTask,
    StageContext,
    TurnTrace,
} from "../chat/lessonState.ts";
import {
    COOLDOWN_SECONDS,
    INSULT_LIMIT,
    classify,
    classifyText,
    insultWarning,
    moderationTexts,
    nextInsultStreak,
} from "../chat/moderation.ts";
import type { ModerationLocale } from "../chat/moderation.ts";
import { HISTORY_LIMIT, buildSystemPrompt, selectHistory } from "../chat/prompt.ts";
import type { ChatHistoryMessage, ExplanationLocale } from "../chat/prompt.ts";
import {
    MAX_OPEN_ATTEMPTS,
    isMostlyCyrillic,
    isOffTopic,
    judgeQuiz,
    openTask,
    quizTask,
    readQuizState,
    revealText,
    withAttempt,
} from "../chat/turnMachine.ts";
import type { QuizState } from "../chat/turnMachine.ts";
import { validateCsrf } from "../csrf.ts";
import { errorEnvelope } from "../http.ts";
import { createRateLimiter, readKey, userKey } from "../rate-limit.ts";
import type { RateLimitStore } from "../rate-limit.ts";
import { createServiceClient, createUserClient } from "../supabase.ts";
import type { SupabaseEnv } from "../supabase.ts";
import { getTutorById } from "../tutorCatalog.ts";
import type { Tutor } from "../tutorCatalog.ts";

/** Окружение чата: ключ OpenRouter есть только у сервера и приходит из composition root (§16.3). */
export interface ChatEnv extends SupabaseEnv {
    readonly OPENROUTER_API_KEY?: string;
    /** Primary-модель чата: слаг из allowlist; не задан — дефолт фабрики клиента. */
    readonly CHAT_MODEL_PRIMARY?: string;
    /** Fallback-модель чата: слаг из allowlist; не задан — дефолт фабрики клиента. */
    readonly CHAT_MODEL_FALLBACK?: string;
}

// ARCHITECT: строгие схемы читаемых строк: набор колонок ровно тот, что мы выбрали, а границы совпадают с
// CHECK-ами схемы (§16.13). Чужая форма — аномалия данных, поэтому уходит в общий обработчик (500).
const SessionRowSchema = z.strictObject({
    id: z.uuid(),
    user_id: z.uuid(),
    tutor_id: z.string().min(1).max(64),
    mode: z.string().min(1).max(32),
});

const PlacementRowSchema = z.strictObject({
    level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
});

const ProfileRowSchema = z.strictObject({
    locale: z.enum(["ru", "en", "es"]),
    daily_minutes: z.number().int().min(5).max(120),
    preferences: z.unknown(),
});

// ARCHITECT: настройки читаются как jsonb: неверный тип значения — аномалия строки, а не запроса.
const PreferencesSchema = z.object({
    autoCorrection: z.boolean().default(true),
    explanationLocale: z.enum(["ru", "en", "es"]).optional(),
});

// ARCHITECT: строка урока читается вместе с планом: plan — это данные урока, над которыми работает сервер,
// и форму им задаёт наш же код (chat/lessonPlan.ts), поэтому поле проверяется отдельно от id.
const LessonRowSchema = z.strictObject({ id: z.uuid(), plan: z.unknown() });

// ARCHITECT: тело продления урока и старта нового урока — один id своей сессии: userId, уровень и план
// клиент не присылает, их выводят из проверенного токена и строк своей сессии (§16.2).
const LessonSessionSchema = z.strictObject({ sessionId: z.uuid() });

/** Профиль для старта нового урока: локаль и дневная норма нужны планировщику. */
const StartProfileRowSchema = z.strictObject({
    locale: z.enum(["ru", "en", "es"]),
    daily_minutes: z.number().int().min(5).max(120),
});

const MessageRowSchema = z.strictObject({
    id: z.uuid(),
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(4000),
    created_at: z.string().min(1),
    // ARCHITECT: payload читается ради викторины прошлого хода и canned-приветствия: по карточке сервер проверяет
    // ответ ученика, а по пустому payload узнаёт, что первое сообщение сессии — приветствие C-6 (§16.2).
    payload: z.unknown(),
});

/** Конверт reserve_message: остатки считает БД, клиент их не присылает. */
const ReserveSchema = z.object({
    lessons_remaining: z.number().int(),
    messages_remaining: z.number().int(),
});

// ARCHITECT: история — один параметр: id своей сессии. strictObject отклоняет лишние ключи query, поэтому
// userId в запросе не проходит (§16.6).
const HistoryQuerySchema = z.strictObject({
    sessionId: z.uuid(),
});

// ARCHITECT: набор колонок истории строгий, а payload читается как unknown: его форму пишет наш же роутер
// (карточки и usage), а разбирает клиент. Чужая форма строки — аномалия данных и уходит в общий обработчик.
const HistoryMessageRowSchema = z.strictObject({
    id: z.uuid(),
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(4000),
    payload: z.unknown(),
    created_at: z.string().min(1),
});

/** Лимит тела: 6 сообщений в минуту на пользователя (middleware считает то же окно по IP). */
const CHAT_WINDOW_MS = 60_000;
const CHAT_MAX = 6;
/** Лимит длины content в схеме messages: ответ модели длиннее быть не может, но обрезка защищает вставку. */
const MESSAGE_MAX_CHARS = 4000;

// ARCHITECT: финал пишет сервер детерминированными строками по локали объяснения (§ ТЗ-27). База — мягкое
// завершение; при ответе на викторину добавляется её итог, а на служебный вопрос — строка про новый урок.
const WRAP_FINISH: Record<ExplanationLocale, string> = {
    ru: "Урок завершён. Продолжим завтра",
    en: "Lesson finished. We will continue tomorrow.",
    es: "Lección terminada. Continuaremos mañana.",
};

const WRAP_QUIZ_CORRECT: Record<ExplanationLocale, string> = {
    ru: "Верно, это засчитано.",
    en: "Correct, that counts.",
    es: "Correcto, cuenta.",
};

const WRAP_QUIZ_WRONG: Record<ExplanationLocale, (answer: string) => string> = {
    ru: (answer) => `Не верно. Верный ответ: ${answer}.`,
    en: (answer) => `Not quite. Correct answer: ${answer}.`,
    es: (answer) => `No exactamente. Respuesta correcta: ${answer}.`,
};

const WRAP_META: Record<ExplanationLocale, string> = {
    ru: "Следующий урок начнётся с новой темы — кнопка «Новый урок».",
    en: "The next lesson starts with a new topic — use the New lesson button.",
    es: "La próxima lección empieza con un tema nuevo: botón «Nueva lección».",
};

/**
 * Текст итогового хода: мягкое завершение плюс (при наличии) итог ответа на викторину и строка про новый урок
 * для служебного вопроса. Строки — серверные константы по локали, а не i18n-ключи (§ ТЗ-27).
 */
function wrapReply(
    locale: ExplanationLocale,
    quizCorrect: boolean | null,
    correctAnswer: string,
    meta: boolean
): string {
    const lines = [WRAP_FINISH[locale]];

    if (quizCorrect === true) lines.push(WRAP_QUIZ_CORRECT[locale]);
    else if (quizCorrect === false) lines.push(WRAP_QUIZ_WRONG[locale](correctAnswer));

    if (meta) lines.push(WRAP_META[locale]);

    return lines.join("\n");
}
/** Код Postgres «нарушение уникальности»: unique (user_id, lower(term)) гасит повтор слова. */
const UNIQUE_VIOLATION = "23505";
/** Текст исключения reserve_message: лимит сообщений на сегодня исчерпан. */
const QUOTA_EXHAUSTED = "QUOTA_EXHAUSTED";
// ARCHITECT: лимит чтения истории тот же, что у остальных чтений (server/routes/sessions.ts): 60 за 15 минут.
// Счёт в памяти — дев/тесты: инстансы Vercel не делят память, прод получит общий RateLimitStore.
const READ_WINDOW_MS = 15 * 60_000;
const READ_MAX = 60;
// ARCHITECT: свежий хвост диалога: limit в прямом порядке отдал бы начало переписки, а не последние реплики.
const HISTORY_PAGE_LIMIT = 50;

const SSE_HEADERS: Record<string, string> = {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    // ARCHITECT: прокси (Vercel) не должен буферизовать поток: иначе дельты придут одним куском.
    "x-accel-buffering": "no",
};

type ServiceClient = ReturnType<typeof createServiceClient>;

/** Кадр SSE: имя события и один JSON-объект — формат, который читает EventSource на клиенте. */
function writeSse(res: Response, event: "delta" | "done" | "error", data: unknown): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ARCHITECT: одна строка лога на ход: источник викторины и правок видно без текста сообщений и PII (§16.11).
// Идемпотентность: строка пишется ровно один раз на ход, повторов и дублей trace нет.
function logTurnTrace(
    lessonId: string,
    turnIndex: number,
    trace: TurnTrace,
    safety: { readonly tone: string; readonly topic: string } | null
): void {
    console.log(
        JSON.stringify({
            level: "info",
            msg: "chat.turn_trace",
            lessonId,
            turnIndex,
            // ARCHITECT: модельный сигнал safety — только наблюдаемость: на вердикт и решения он не влияет.
            safetyTone: safety?.tone ?? "neutral",
            safetyTopic: safety?.topic ?? "neutral",
            trace,
        })
    );
}

/** Резерв не состоялся из-за лимита: отказ по квоте отличается от сбоя БД по тексту исключения. */
function isQuotaExhausted(error: { readonly message?: string } | null): boolean {
    return error !== null && (error.message ?? "").includes(QUOTA_EXHAUSTED);
}
/** Возврат резерва: вызывается на отказе модели, обрыве клиента и битом ответе. */
async function releaseMessage(client: ServiceClient, userId: string): Promise<void> {
    const released = await client.rpc("release_message", { p_user_id: userId });

    if (released.error !== null) throw released.error;
}

/** Код конверта исчерпанной квоты урока: дневная и месячная грани несут разные строки клиента. */
export type LessonQuotaCode = "LESSON_QUOTA" | "LESSON_QUOTA_MONTHLY";

/**
 * Резерв урока: вызывается ДО вставки строки lessons, поэтому урок без резерва не создаётся, а параллельные
 * запросы не обходят дневной и месячный кап урока. null — резерв взят; иначе код конверта для исчерпанной
 * грани (дневной или месячной). Прочие ошибки БД пробрасываются и уходят общим обработчиком как аномалия.
 */
export async function reserveLesson(
    client: ServiceClient,
    userId: string
): Promise<LessonQuotaCode | null> {
    const reserved = await client.rpc("reserve_lesson", { p_user_id: userId });

    if (reserved.error === null) return null;

    // ARCHITECT: грань квоты различает текст исключения БД (reserve_lesson): суффикс :daily/:month.
    const message = reserved.error.message ?? "";

    if (message.includes("QUOTA_EXHAUSTED:lessons:month")) return "LESSON_QUOTA_MONTHLY";
    if (isQuotaExhausted(reserved.error)) return "LESSON_QUOTA";

    throw reserved.error;
}

/** Возврат резерва урока: вызывается, когда урок после резерва так и не создан (сбой вставки). */
export async function releaseLesson(client: ServiceClient, userId: string): Promise<void> {
    const released = await client.rpc("release_lesson", { p_user_id: userId });

    if (released.error !== null) throw released.error;
}

/** Строка истории в порядке диалога: роль, время и (у сообщений из БД) payload. */
interface OrderableHistoryRow {
    readonly created_at: string;
    readonly role: string;
    readonly payload?: unknown;
}

/** Вторая часть хода помечена в payload флагом followUp: у разбора этого флага нет. */
function isFollowUpRow(payload: unknown): boolean {
    return (
        typeof payload === "object" &&
        payload !== null &&
        (payload as { readonly followUp?: unknown }).followUp === true
    );
}

function rankOfHistoryRow(row: OrderableHistoryRow): number {
    if (row.role === "user") return 0;

    return isFollowUpRow(row.payload) ? 2 : 1;
}

/**
 * Порядок реплик по возрастанию времени. Внутри одной метки времени сначала идёт реплика ученика, затем разбор
 * репетитора и последней — вторая часть хода: пара и продолжение пишутся одной вставкой, поэтому created_at у
 * них общий, а id случаен. Без этого правила лента после перезагрузки показала бы следующую активность раньше
 * разбора (порядок в потоке и в истории разошёлся бы).
 */
function orderHistoryAsc<T extends OrderableHistoryRow>(rows: readonly T[]): T[] {
    return [...rows].sort((left, right) => {
        if (left.created_at !== right.created_at)
            return left.created_at < right.created_at ? -1 : 1;

        return rankOfHistoryRow(left) - rankOfHistoryRow(right);
    });
}

/** Викторина из payload ответа: null — в этом ходу проверки не было. */
function storedQuiz(payload: unknown): Quiz | null {
    if (typeof payload !== "object" || payload === null) return null;

    const cards = ChatCardsSchema.safeParse((payload as { readonly cards?: unknown }).cards);

    return cards.success ? cards.data.quiz : null;
}

interface ChatHistory {
    readonly activities: Map<string, { prompt: string; translation: string | null }>;
    readonly openingId: string | null;
    readonly messages: ChatHistoryMessage[];
    /** Викторина последнего ответа: с ней сверяется ответ, который клиент прислал со следующим ходом. */
    readonly lastQuiz: Quiz | null;
    readonly quizId: string | null;
    /** Canned-приветствие C-6, если оно ещё первое в ленте: на первом ходу его заменяет модельное (§спец. 7). */
    readonly greetingId: string | null;
}

/** Приветствие C-6: профиль голоса есть, карточек и расхода нет. */
function isCannedGreeting(payload: unknown): boolean {
    if (typeof payload !== "object" || payload === null) return false;

    const record = payload as {
        readonly voiceId?: unknown;
        readonly cards?: unknown;
        readonly usage?: unknown;
    };

    return (
        typeof record.voiceId === "string" &&
        record.cards === undefined &&
        record.usage === undefined
    );
}

/** Приветствие несёт карточку знакомства: такое сообщение из ленты не удаляется (§ ТЗ-4). */
function hasOpeningPayload(payload: unknown): boolean {
    return (
        typeof payload === "object" &&
        payload !== null &&
        (payload as { readonly opening?: unknown }).opening !== undefined
    );
}

/** Предыдущая реплика ученика: она нужна, чтобы «верно по правилу» считалось только в другом предложении. */
function previousMessageOf(messages: readonly ChatHistoryMessage[]): string | null {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const row = messages[index];

        if (row.role === "user") return row.content;
    }

    return null;
}

// ARCHITECT: история читается только текущего урока (последняя строка lessons), а не сессии целиком: промпт,
// lastQuiz, previousMessage и canned-приветствие нового урока не тянут задания прошлых — урок изолирован. Лента
// GET /history по-прежнему собирается по всем урокам сессии.
/** История текущего урока читается пользовательским клиентом под RLS select-own (§16.5). */
async function readHistory(
    env: SupabaseEnv,
    accessToken: string,
    sessionId: string
): Promise<ChatHistory> {
    const client = createUserClient(env, accessToken);
    const lessons = await client
        .from("lessons")
        .select("id")
        .eq("session_id", sessionId)
        .order("started_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1);

    if (lessons.error !== null) throw lessons.error;

    const lessonIds = (lessons.data ?? []).map((row) => row.id);

    if (lessonIds.length === 0)
        return {
            activities: new Map(),
            openingId: null,
            messages: [],
            lastQuiz: null,
            quizId: null,
            greetingId: null,
        };

    const messages = await client
        .from("messages")
        .select("id, role, content, created_at, payload")
        .in("lesson_id", lessonIds)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(HISTORY_LIMIT);

    if (messages.error !== null) throw messages.error;

    const parsed = z.array(MessageRowSchema).safeParse(messages.data);

    if (!parsed.success) throw parsed.error;

    // ARCHITECT: из БД приходят новые сверху, в промпт уходят по возрастанию времени — порядок диалога.
    const ordered = orderHistoryAsc(parsed.data);
    let lastQuiz: Quiz | null = null;
    let quizId: string | null = null;
    const activities: ChatHistory["activities"] = new Map();
    let openingId: string | null = null;

    for (const row of ordered) {
        if (row.role !== "assistant") continue;

        const quiz = storedQuiz(row.payload);

        const payload = z
            .object({
                task: z.string().optional(),
                taskTranslation: z.string().nullish(),
                opening: z
                    .object({ task: z.string(), translation: z.string().nullish() })
                    .nullish(),
            })
            .safeParse(row.payload);
        const info = payload.success ? payload.data : null;
        const prompt = info?.task ?? quiz?.prompt ?? info?.opening?.task;
        if (info?.opening) openingId = row.id;
        if (prompt)
            activities.set(row.id, {
                prompt,
                translation:
                    quiz?.translation ??
                    info?.taskTranslation ??
                    info?.opening?.translation ??
                    null,
            });

        if (quiz !== null) {
            lastQuiz = quiz;
            quizId = row.id;
        }
    }

    const first = ordered[0];

    return {
        activities,
        openingId,
        messages: ordered.map((row, index) => {
            // Задание видно ученику отдельно от реплики. В историю модели оно входит как данные ассистента.
            const payload = row.payload;
            if (
                index === ordered.length - 1 &&
                row.role === "assistant" &&
                typeof payload === "object" &&
                payload !== null
            ) {
                const task =
                    "task" in payload && typeof payload.task === "string"
                        ? payload.task
                        : storedQuiz(payload)?.prompt;
                if (task)
                    return {
                        role: row.role,
                        content:
                            row.content +
                            "\n[Previous activity, context only] " +
                            JSON.stringify(task.slice(0, 600)),
                    };
            }
            return { role: row.role, content: row.content };
        }),
        quizId,
        lastQuiz,
        greetingId:
            first !== undefined &&
            first.role === "assistant" &&
            isCannedGreeting(first.payload) &&
            !hasOpeningPayload(first.payload)
                ? first.id
                : null,
    };
}

/** Запись урока в jsonb: план карточки цели и состояние движка — единственное место, где живёт урок. */
async function persistLesson(
    client: ServiceClient,
    lessonId: string,
    plan: LessonPlan,
    state: LessonState
): Promise<LessonState> {
    // ARCHITECT: ревизия растёт на каждой записи, а обновление идёт с фильтром по прежней rev: параллельный ход
    // не находит строку и получает код LESSON_CONFLICT вместо тихой потери (§ ТЗ-30). Legacy-строка без rev
    // читается как rev 0, поэтому её фильтр ловит и null, и 0 — первый ход после деплоя старый урок не теряет
    // (§ ТЗ-31). Запись всегда ставит rev+1, поэтому дальше строка защищена точной ревизией.
    const next: LessonState = { ...state, rev: state.rev + 1 };
    const base = client
        .from("lessons")
        .update({ plan: { plan, state: next } })
        .is("plan->>practiceV2", null)
        .is("plan->>practiceLease", null)
        .eq("id", lessonId);
    const filter = stateRevFilter(state.rev);
    const updated = await (
        filter.legacy ? base.or(filter.value) : base.eq(LESSON_REV_COLUMN, filter.value)
    ).select("id");

    if (updated.error !== null) throw updated.error;
    if ((updated.data ?? []).length === 0) throw new Error("LESSON_CONFLICT");

    return next;
}

/** Строка сообщения-задачи вместе с владельцем сессии: своё окно викторины есть только у своих сессий. */
interface TaskMessageRow {
    readonly lesson_id: string;
    readonly payload: unknown;
    readonly lessons: {
        readonly session_id: string;
        readonly sessions: { readonly user_id: string };
    };
}

/** Задача для клиента: вид, тип викторины и id сообщения, по которому уходит ответ (§спец. 1). */
function pendingView(task: PendingTask | null): PendingTaskView | null {
    return task === null
        ? null
        : { kind: task.kind, quizType: task.quizType, messageId: task.messageId };
}

/** Сообщение задачи: payload нужен и для состояния викторины, и для отложенной второй части (§спец. 9). */
async function readTaskMessage(
    client: ServiceClient,
    messageId: string
): Promise<{ readonly payload: Record<string, unknown>; readonly held: string | null } | null> {
    const row = await client.from("messages").select("payload").eq("id", messageId).maybeSingle();

    if (row.error !== null) throw row.error;

    const payload = row.data?.payload;

    if (typeof payload !== "object" || payload === null) return null;

    const record = payload as Record<string, unknown>;
    const held = record.held;

    return { payload: record, held: typeof held === "string" && held !== "" ? held : null };
}

// ARCHITECT: удержанную часть убираем из payload в тот же момент, когда отпускаем: отпустить её дважды
// нельзя, а повтор запроса на ответ викторины отсекается состоянием quizState (§спец. 9).
function withoutHeld(payload: Record<string, unknown>): Record<string, unknown> {
    const rest = { ...payload };

    delete rest.held;

    return rest;
}

/** Состояние викторины пишется в payload её сообщения: повтор невозможен, упрощённый повтор виден после перезагрузки. */
async function writeQuizPayload(
    client: ServiceClient,
    messageId: string,
    payload: Record<string, unknown>,
    quizState: QuizState,
    quiz: Quiz | null
): Promise<void> {
    const cards = payload.cards;

    const next =
        quiz === null || typeof cards !== "object" || cards === null
            ? { ...payload, quizState }
            : { ...payload, quizState, cards: { ...(cards as Record<string, unknown>), quiz } };
    const updated = await client.from("messages").update({ payload: next }).eq("id", messageId);

    if (updated.error !== null) throw updated.error;
}

/** Расход токенов за текущий месяц: месячного лимита в БД нет, бюджет задаёт движок (lessonState.ts). */
async function readMonthTokens(client: ServiceClient, userId: string): Promise<number> {
    const monthStart = new Date();
    monthStart.setUTCDate(1);

    const rows = await client
        .from("usage_counters")
        .select("tokens_used")
        .eq("user_id", userId)
        .gte("date", monthStart.toISOString().slice(0, 10));

    if (rows.error !== null) throw rows.error;

    return (rows.data ?? []).reduce((total, row) => total + row.tokens_used, 0);
}

/** Сколько последних уроков исключается из выбора сцены: сцена не повторяется неделю занятий. */
const RECENT_SEED_LESSONS = 5;

/** Сцены последних уроков пользователя: их не выбираем заново; чтение идёт под RLS владельца (§16.5). */
async function recentSeeds(
    env: SupabaseEnv,
    accessToken: string,
    userId: string
): Promise<string[]> {
    const rows = await createUserClient(env, accessToken)
        .from("lessons")
        .select("plan, sessions!inner(user_id)")
        .eq("sessions.user_id", userId)
        .order("started_at", { ascending: false })
        .limit(RECENT_SEED_LESSONS);

    if (rows.error !== null) throw rows.error;

    const seeds: string[] = [];

    for (const row of rows.data ?? []) {
        const state = readLessonDocument(row.plan)?.state;

        if (state !== null && state !== undefined) seeds.push(state.seed);
    }

    return seeds;
}

/**
 * Память последних пяти уроков пользователя для старта нового урока: сцены и открывающие вопросы, которые он
 * не повторяет. Читается сервисным клиентом после проверки владения сессией (как и старт урока), поэтому в
 * память попадают уроки только этого ученика.
 */
async function recentLessonMemory(
    client: ServiceClient,
    userId: string
): Promise<{ readonly seeds: string[]; readonly openings: string[] }> {
    const rows = await client
        .from("lessons")
        .select("plan, sessions!inner(user_id)")
        .eq("sessions.user_id", userId)
        .order("started_at", { ascending: false })
        .limit(RECENT_SEED_LESSONS);

    if (rows.error !== null) throw rows.error;

    const seeds: string[] = [];
    const openings: string[] = [];

    for (const row of rows.data ?? []) {
        const state = readLessonDocument(row.plan)?.state;

        if (state === null || state === undefined) continue;

        seeds.push(state.seed);
        if (state.opening !== null) openings.push(state.opening);
    }

    return { seeds, openings };
}

/**
 * Полное число уроков пользователя (по всем сессиям): индекс сцены нового урока берётся отсюда, а не из длины
 * усечённого списка последних пяти, поэтому сцена не повторяется через несколько занятий (§ ТЗ-31). Счёт идёт
 * до вставки нового урока, поэтому в число входят только прошлые уроки.
 */
async function countUserLessons(client: ServiceClient, userId: string): Promise<number> {
    const { count, error } = await client
        .from("lessons")
        .select("id, sessions!inner(user_id)", { count: "exact", head: true })
        .eq("sessions.user_id", userId);

    if (error !== null) throw error;

    return count ?? 0;
}

/** Урок сессии: строка в БД, план карточки цели и состояние движка (null — состояние ещё не собиралось). */
interface ResolvedLesson {
    readonly id: string;
    readonly plan: LessonPlan;
    readonly state: LessonState | null;
}

/**
 * Урок сессии вместе с планом и состоянием движка: последний урок или новый. План и состояние пересобираются,
 * если строка пришла без них (старая запись или сбой вставки приветствия) — карточка цели и ход урока не
 * должны пропадать из-за строки, которую писал не наш код (§16.13).
 */
async function resolveLesson(
    client: ServiceClient,
    input: {
        readonly sessionId: string;
        readonly userId: string;
        readonly dailyMinutes: number;
        readonly level: LessonLevel;
        readonly mode: string;
        readonly locale: PlanLocale;
    }
): Promise<ResolvedLesson> {
    const planInput = { level: input.level, mode: modeOf(input.mode), locale: input.locale };
    // ARCHITECT: план собирается один раз на урок и ведёт его дальше пройденного: правило и слова приходят из
    // дорожной карты ученика, поэтому карту читаем здесь же, а не на каждом ходу (§ дорожная карта).
    const planWithRoadmap = async (): Promise<LessonPlan> =>
        buildLessonPlan({
            ...planInput,
            roadmap: await loadRoadmap(client, {
                userId: input.userId,
                level: input.level,
                mode: modeOf(input.mode),
                locale: input.locale,
            }),
        });
    // ARCHITECT: стартовое состояние строки урока: его rev нужен конфликт-безопасной записи, а наружу оно уходит
    // как null — вызывающий пересобирает состояние с исключением сцен прошлых уроков (§ ТЗ-30).
    const startState = (plan: LessonPlan): LessonState =>
        buildLessonState({ ...planInput, plan, turnsLeft: 0 });
    const existing = await client
        .from("lessons")
        .select("id, plan")
        .eq("session_id", input.sessionId)
        .order("started_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (existing.error !== null) throw existing.error;

    const row = LessonRowSchema.safeParse(existing.data);

    if (row.success) {
        const document = readLessonDocument(row.data.plan);

        // ARCHITECT: документ с состоянием отдаётся как есть: запись хода найдёт строку по rev (§ ТЗ-30).
        if (document !== null && document.state !== null)
            return { id: row.data.id, plan: document.plan, state: document.state };

        // ARCHITECT: строка без состояния (старая плоская запись или битый план) переписывается документом
        // { plan, state }: стартовая ревизия появляется до первого хода, поэтому запись хода её найдёт (§ ТЗ-30).
        const plan = document?.plan ?? (await planWithRoadmap());
        const written = await client
            .from("lessons")
            .update({ plan: { plan, state: startState(plan) } })
            .eq("id", row.data.id);

        if (written.error !== null) throw written.error;

        return { id: row.data.id, plan, state: null };
    }

    // ARCHITECT: новый урок пишется документом { plan, state }: стартовая ревизия нужна конфликт-безопасной
    // записи, а первый ход пересоберёт состояние с исключением сцен (§ ТЗ-30).
    const plan = await planWithRoadmap();
    const created = await client
        .from("lessons")
        .insert({
            session_id: input.sessionId,
            daily_minutes: input.dailyMinutes,
            plan: { plan, state: startState(plan) },
        })
        .select("id, plan")
        .single();

    if (created.error !== null) throw created.error;

    const inserted = LessonRowSchema.safeParse(created.data);

    if (!inserted.success) throw inserted.error;

    const document = readLessonDocument(inserted.data.plan);

    // ARCHITECT: состояние наружу не отдаётся: его пересобирает вызывающий с исключением сцен, поэтому сцена
    // первого хода не повторяет прошлые уроки.
    return {
        id: inserted.data.id,
        plan: document?.plan ?? plan,
        state: null,
    };
}

/**
 * Новый урок внутри существующей сессии: план ведёт дорожная карта ученика (как в resolveLesson), а в
 * сообщения нового урока пишутся приветствие и первое задание — теми же билдерами, что при создании сессии.
 * null — у пользователя нет профиля или результата теста: урок не начинается, и вызывающий отвечает 403.
 */
export async function startNextLesson(
    client: ServiceClient,
    input: {
        readonly userId: string;
        readonly sessionId: string;
        readonly tutor: Tutor;
        readonly mode: string;
    }
): Promise<{ readonly lessonId: string; readonly plan: LessonPlan } | null> {
    const profile = await client
        .from("profiles")
        .select("locale, daily_minutes")
        .eq("id", input.userId)
        .maybeSingle();

    if (profile.error !== null) throw profile.error;

    const placement = await client
        .from("placement_results")
        .select("level")
        .eq("user_id", input.userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (placement.error !== null) throw placement.error;

    const profileRow = StartProfileRowSchema.safeParse(profile.data);
    const placementRow = PlacementRowSchema.safeParse(placement.data);

    if (!profileRow.success || !placementRow.success) return null;

    const level = placementRow.data.level;
    const locale = profileRow.data.locale;
    const mode = modeOf(input.mode);
    const plan = buildLessonPlan({
        level,
        mode,
        locale,
        roadmap: await loadRoadmap(client, { userId: input.userId, level, mode, locale }),
    });
    // ARCHITECT: состояние нового урока собирается заново (buildLessonState — свежее, без pendingTask): первый
    // экран не пустой, а сцена первого хода совпадает с записанной. Сцены последних пяти уроков исключаются,
    // поэтому новый урок не тащит сцену прошлого и не повторяет открывающий вопрос.
    const memory = await recentLessonMemory(client, input.userId);
    // ARCHITECT: индекс сцены — полное число прошлых уроков, а не длина списка последних пяти: сцена двигается с
    // каждым занятием и не застревает на пяти (§ ТЗ-31). Исключение последних пяти сцен сохраняется.
    const lessonIndex = await countUserLessons(client, input.userId);
    let scene = buildLessonState({
        level,
        mode,
        locale,
        plan,
        turnsLeft: 0,
        excludeSeeds: memory.seeds,
        lessonIndex,
    });
    let opening = buildOpening({ sceneId: scene.seed, level, locale });
    // ARCHITECT: открытие совпадает с прошлым только если сцены исчерпаны: тогда сцена сдвигается, пока вопрос
    // не станет новым. Обычно достаточно исключения сцен — вопрос у каждой сцены свой.
    for (
        let step = 0;
        step < memory.seeds.length && opening !== "" && memory.openings.includes(opening);
        step += 1
    ) {
        scene = buildLessonState({
            level,
            mode,
            locale,
            plan,
            turnsLeft: 0,
            excludeSeeds: [...memory.seeds, scene.seed],
            lessonIndex,
        });
        opening = buildOpening({ sceneId: scene.seed, level, locale });
    }
    const greeting = buildLessonGreeting({
        tutor: input.tutor,
        mode: input.mode,
        locale,
        plan,
        sceneId: scene.seed,
        level,
    });
    const document = { plan, state: { ...scene, opening: greeting.opening.task || opening } };
    const created = await client
        .from("lessons")
        .insert({
            session_id: input.sessionId,
            daily_minutes: profileRow.data.daily_minutes,
            plan: document,
        })
        .select("id, plan")
        .single();

    if (created.error !== null) throw created.error;

    const lesson = LessonRowSchema.safeParse(created.data);

    if (!lesson.success) throw lesson.error;

    // ARCHITECT: приветствие и opening помечены так же, как в сессии: opening сортируется после приветствия,
    // а карточка знакомства остаётся первым сообщением нового урока (§ ТЗ-4).
    const inserted = await client.from("messages").insert({
        lesson_id: lesson.data.id,
        role: "assistant",
        content: greeting.content,
        payload: {
            tutorId: input.tutor.id,
            voiceId: input.tutor.voiceId,
            opening: greeting.opening,
            task: greeting.opening.task,
            taskTranslation: greeting.opening.translation,
        },
    });

    if (inserted.error !== null) throw inserted.error;

    return { lessonId: lesson.data.id, plan };
}

// ARCHITECT: стоп-лист служебных слов переехал в каталог урока (server/chat/lessonCatalog.ts): им же фильтруются
// целевые слова дорожной карты, поэтому список один (§ ТЗ-30).

// ARCHITECT: расписание слов ведёт движок урока (next_word_due), поэтому частота карточек больше не считается
// шагом плана: ход сам знает, пора ли вводить слово (server/chat/lessonState.ts).

/**
 * Урок сессии закрыт: читается последняя строка lessons и её состояние. Проверка идёт до резерва квоты и до
 * вызова модели, поэтому закрытый урок не тратит ни сообщение, ни токены (§ терминальное состояние).
 */
async function sessionLessonClosed(client: ServiceClient, sessionId: string): Promise<boolean> {
    const row = await client
        .from("lessons")
        .select("plan")
        .eq("session_id", sessionId)
        .order("started_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (row.error !== null) throw row.error;

    const plan = row.data?.plan;
    if (plan && typeof plan === "object" && ("practiceV2" in plan || "practiceLease" in plan))
        return true;
    return readLessonDocument(plan)?.state?.closed === true;
}

/** Кандидат в словарь: не служебное слово и не короче трёх букв — «it» и «of» словарём не считаются. */
function isAutoWordCandidate(term: string): boolean {
    const value = term.trim().toLowerCase();

    return value.length >= 3 && !AUTO_WORD_STOP_LIST.has(value);
}

/**
 * Авто-слово урока. Качество и существование проверяются до вставки: служебное слово и повтор не занимают даже
 * попытки записи, а unique (user_id, lower(term)) остаётся последней защитой от гонки (§16.6). true — слово
 * действительно лежит в словаре: только тогда карточка слова уходит клиенту.
 */
async function addVocabWord(
    client: ServiceClient,
    userId: string,
    word: VocabWord
): Promise<boolean> {
    if (!isAutoWordCandidate(word.term)) return false;

    // ARCHITECT: метасимволы LIKE экранируются, иначе term с % или _ нашёл бы чужую строку.
    const escaped = word.term.trim().replace(/[\\%_]/g, "\\$&");
    const existing = await client
        .from("vocabulary")
        .select("id")
        .eq("user_id", userId)
        .ilike("term", escaped)
        .maybeSingle();

    if (existing.error !== null) throw existing.error;

    // ARCHITECT: слово уже в словаре — это не ошибка и не повод показать карточку заново: урок его не «добавляет».
    if (existing.data !== null) return false;

    const inserted = await client.from("vocabulary").insert({
        user_id: userId,
        term: word.term,
        translation: word.translation,
        context: word.context,
    });

    if (inserted.error === null || inserted.error.code === UNIQUE_VIOLATION) return true;

    throw inserted.error;
}
/** Строка модерации: счётчик оскорблений подряд и срок паузы. Строку пишет только сервер (§16.6). */
const ModerationRowSchema = z.strictObject({
    insult_streak: z.number().int().min(0).max(999),
    cooldown_until: z.string().min(1).nullable(),
});

interface ModerationState {
    readonly insult_streak: number;
    readonly cooldown_until: string | null;
}

/** Состояние модерации пользователя: строки может не быть — это «оскорблений и паузы не было». */
async function readModeration(client: ServiceClient, userId: string): Promise<ModerationState> {
    const row = await client
        .from("chat_moderation")
        .select("insult_streak, cooldown_until")
        .eq("user_id", userId)
        .maybeSingle();

    if (row.error !== null) throw row.error;

    const parsed = ModerationRowSchema.safeParse(row.data);

    return parsed.success ? parsed.data : { insult_streak: 0, cooldown_until: null };
}

/** Запись модерации: сервисный клиент, потому что у authenticated политик insert/update нет (§16.6). */
async function writeModeration(
    client: ServiceClient,
    userId: string,
    next: { readonly insultStreak: number; readonly cooldownUntil: string | null }
): Promise<void> {
    const saved = await client.from("chat_moderation").upsert(
        {
            user_id: userId,
            insult_streak: next.insultStreak,
            cooldown_until: next.cooldownUntil,
            updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
    );

    if (saved.error !== null) throw saved.error;
}

/** Остаток паузы в секундах: 0 — паузы нет. Битая метка времени паузой не считается. */
function cooldownSecondsLeft(until: string | null): number {
    if (until === null) return 0;

    const at = Date.parse(until);

    return Number.isNaN(at) ? 0 : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/** Строка лимитов плана: нет строки в БД — счётчик сообщений скрыт, бюджет — fallback-константа. */
const EntitlementRowSchema = z.strictObject({
    daily_messages_limit: z.number().int().min(0),
    monthly_token_budget: z.number().int().min(0),
});

const UsageRowSchema = z.strictObject({ messages_used: z.number().int().min(0) });

interface EntitlementLimits {
    /** Остаток сообщений дня: null — лимита в БД нет, счётчик не показывается. */
    readonly messagesLeft: number | null;
    /** Бюджет плана: строка отсутствует — fallback-константа движка. */
    readonly monthlyBudget: number;
}

/**
 * Лимиты плана: остаток сообщений дня и месячный бюджет токенов из одной строки entitlements. Считает сервер
 * из того же источника, что reserve_message, поэтому числа в шапке совпадают с фактическим расходом квоты.
 */
async function readEntitlementLimits(
    client: ServiceClient,
    userId: string
): Promise<EntitlementLimits> {
    const limit = await client
        .from("entitlements")
        .select("daily_messages_limit, monthly_token_budget")
        .eq("user_id", userId)
        .maybeSingle();

    if (limit.error !== null) throw limit.error;

    const parsed = EntitlementRowSchema.safeParse(limit.data);

    if (!parsed.success) return { messagesLeft: null, monthlyBudget: MONTHLY_TOKEN_BUDGET };

    const used = await client
        .from("usage_counters")
        .select("messages_used")
        .eq("user_id", userId)
        .eq("date", new Date().toISOString().slice(0, 10))
        .maybeSingle();

    if (used.error !== null) throw used.error;

    const consumed = UsageRowSchema.safeParse(used.data);

    return {
        messagesLeft: Math.max(
            0,
            parsed.data.daily_messages_limit - (consumed.success ? consumed.data.messages_used : 0)
        ),
        monthlyBudget: parsed.data.monthly_token_budget,
    };
}

/** Счётчики шапки: слова урока по статусам, остаток сообщений дня, остаток ходов и бюджет. */
interface HeaderCounters {
    readonly wordsIntroduced: number;
    readonly wordsTotal: number;
    /** Слова, употреблённые учеником сами: отдельный смысл от «показано». */
    readonly wordsProduced: number;
    readonly messagesLeft: number | null;
    /** Остаток ходов урока: цель урока и остаток дня, обнуляется исчерпанным бюджетом. */
    readonly turnsLeft: number;
}

/**
 * Счётчики шапки считает сервер: слова — по статусам состояния урока, остаток сообщений — по квоте,
 * ходы — по цели урока и бюджету плана. Клиент эти числа не вычисляет и не подменяет (§16.8).
 */
function headerCounters(
    state: LessonState | null,
    messagesLeft: number | null,
    budgetLeft: number
): HeaderCounters {
    const words = state?.words ?? [];

    return {
        wordsIntroduced: words.filter(wasIntroduced).length,
        wordsTotal: words.length,
        wordsProduced: words.filter((word) => wasIntroduced(word) && word.status === "produced")
            .length,
        messagesLeft,
        // ARCHITECT: лимита сообщений в БД нет — дневной остаток не ограничивает подпись ходов.
        turnsLeft:
            state === null
                ? 0
                : lessonTurnsLeft(state, messagesLeft ?? Number.POSITIVE_INFINITY, budgetLeft),
    };
}

function assessReply(
    reply: AiReply,
    message: string,
    explanationLocale: ExplanationLocale,
    autoCorrection: boolean,
    quizRequired: boolean
) {
    const extracted =
        reply.cardsJson === null
            ? extractCardsFromText(reply.text)
            : { text: reply.text, cardsJson: reply.cardsJson };
    const outcome = resolveCards(extracted.cardsJson, message, quizRequired);

    // ARCHITECT: карточки — best-effort: ни отсутствие маркера, ни битый JSON не делают ответ битым,
    // текст репетитора сохраняется и уходит клиенту. Причина отбрасывания пишется одной строкой лога
    // без самого JSON и без текста сообщения (§16.7, §16.8, §16.11).
    if (outcome.kind === "dropped")
        console.log(
            JSON.stringify({
                level: "info",
                msg: "chat.cards_dropped",
                reason: outcome.reason,
            })
        );

    const cards = outcome.kind === "cards" ? outcome.cards : null;
    // ARCHITECT: правки по русскому тексту не разбираем: карточка исправления в ходу не создаётся.
    // ARCHITECT: правки модели — недоверенный вывод: сервер режет их на значимые фрагменты со
    // смещениями и отбрасывает незначимое (регистр, пунктуация, строчная i) и выдуманное. Делается это
    // до сохранения и до отдачи клиенту, поэтому в ленте и в карточке один и тот же фрагмент (§ ТЗ-9).
    // ARCHITECT: серверный fallback правок: блок карточек модель могла не вернуть или прислать битым —
    // тогда correctedMessage вытаскивается из сырого JSON, и разбор ошибки всё равно строится диффом (§ ТЗ-22).
    const salvaged = cards === null ? salvageCorrectedMessage(extracted.cardsJson) : null;
    const correctedSource = cards?.correctedMessage ?? salvaged;
    // ARCHITECT: выключенная автокоррекция гасит правки на сервере: correctedMessage модели не доверяем,
    // поэтому карточек правок, ошибки правила и паттерна нет (§ ТЗ-30).
    const built = !autoCorrection
        ? null
        : buildCorrections(
              message,
              correctedSource,
              cards?.corrections ?? salvageCorrectionHints(extracted.cardsJson, message),
              explanationLocale
          );
    const fragments = built?.fragments ?? [];
    const corrections = fragments.map((fragment) => ({
        fragment: fragment.before,
        rule: fragment.rule,
        examples: [fragment.after],
        kind: "error" as const,
        errorType: fragment.errorType,
        start: fragment.start,
        end: fragment.end,
    }));
    const errorCorrection = fragments[0] ?? null;
    const hasError = errorCorrection !== null;

    return { cards, extracted, correctedSource, built, corrections, errorCorrection, hasError };
}

async function accountReply(service: ServiceClient, userId: string, reply: AiReply) {
    const usage = {
        promptTokens: reply.usage.promptTokens,
        completionTokens: reply.usage.completionTokens,
        model: reply.model,
    };
    const tokens = usage.promptTokens + usage.completionTokens;

    // ARCHITECT: расход пишется до сохранения сообщений: если месячный агрегат не записался,
    // история не должна получить пару, за которую сервис не учёл расход.
    if (tokens > 0) {
        const recorded = await service.rpc("record_ai_tokens", {
            p_user_id: userId,
            p_tokens: tokens,
        });

        if (recorded.error !== null) throw recorded.error;
    }

    return { usage, tokens };
}

export function createChatRouter(options: {
    readonly env: ChatEnv;
    readonly store: RateLimitStore;
}): Router {
    const { env, store } = options;
    const router = Router();
    // ARCHITECT: порядок middleware — лимитер, потом CSRF, потом обработчик: поток без CSRF-пары
    // отсекается до Supabase и до заказа модели (как в sessions.ts).
    // ARCHITECT: ключ сообщения и ответа викторины — "chat:" + userId (иначе адрес): отправка считается на
    // пользователя, поэтому за NAT лимит не делится на всех, а общий стор переживает cold start (§16.7).
    const burstLimiter = createRateLimiter({
        store,
        windowMs: CHAT_WINDOW_MS,
        max: CHAT_MAX,
        keyOf: userKey("chat"),
    });
    // ARCHITECT: чтение истории лимитируется ключом чтения: отправка сообщения платная, чтение — нет, и общий
    // счётчик позволил бы вычитывать историю вместо ответов модели.
    const historyLimiter = createRateLimiter({
        store,
        windowMs: READ_WINDOW_MS,
        max: READ_MAX,
        keyOf: readKey,
    });
    // ARCHITECT: ответ на викторину не расходует сообщение, но считается тем же ключом "chat:" + userId, что и
    // отправка: иначе карточку можно было бы перебирать сколько угодно раз (§16.7).
    const quizLimiter = createRateLimiter({
        store,
        windowMs: CHAT_WINDOW_MS,
        max: CHAT_MAX,
        keyOf: userKey("chat"),
    });
    // Board actions never order a model response. Bound guesses separately
    // so a retry doesn't use up the ability to leave the board or chat.
    const exerciseAnswers = userKey("chat:exercise:answer");
    const exerciseControls = userKey("chat:exercise:control");
    const exerciseLimiter = createRateLimiter({
        store,
        windowMs: CHAT_WINDOW_MS,
        max: CHAT_MAX,
        keyOf: (req, res) =>
            req.body.action.operation === "answer"
                ? exerciseAnswers(req, res)
                : exerciseControls(req, res),
    });
    // ARCHITECT: продление урока и старт нового урока не расходуют сообщение, но лимитируются своим ключом:
    // иначе офер закрепления можно было бы продлевать в цикле (§16.7).
    const lessonLimiter = createRateLimiter({
        store,
        windowMs: CHAT_WINDOW_MS,
        max: CHAT_MAX,
        keyOf: userKey("chat:lesson"),
    });
    // ARCHITECT: кэш проверки токена — на экземпляр роутера: verifyAccessToken сам ограничивает срок записи
    // min от ttl кэша и exp токена.
    const tokenCache = createInMemoryTokenCache();
    // ARCHITECT: личность проверяется ДО лимитера: счётчик считает по проверенному userId, а не по куке (§16.7).
    const verify = requireVerifiedUser(env, tokenCache);
    // ARCHITECT: без ключа роутер отвечает 500 и в модель не ходит: анонимный заказ недопустим (§16.3).
    const apiKey = env.OPENROUTER_API_KEY;
    // ARCHITECT: конфигурация моделей приходит из env: слаги сверяются с allowlist в фабрике клиента, поэтому
    // опечатка в primary или fallback останавливает старт, а не первый заказ (§16.3).
    const ai: AiClient | null =
        apiKey === undefined || apiKey === ""
            ? null
            : createOpenRouterClient({
                  apiKey,
                  primary: env.CHAT_MODEL_PRIMARY,
                  fallback: env.CHAT_MODEL_FALLBACK,
              });

    // ARCHITECT: чтение истории — сохранённая пара сообщений своей сессии: роль, текст и payload с карточками.
    // Порядок middleware как у остальных чтений: сначала лимитер, потом токен. CSRF не нужен — GET смысла не меняет.
    router.get("/history", verify, historyLimiter, async (req: Request, res: Response) => {
        // ARCHITECT: личность уже проверена requireVerifiedUser; токен нужен чтению под RLS (§16.5).
        const userId = verifiedUserId(res);
        const accessToken = verifiedAccessToken(res);
        const query = HistoryQuerySchema.safeParse(req.query);

        if (!query.success) {
            res.status(400).json(errorEnvelope("BAD_REQUEST", res));
            return;
        }

        const service = createServiceClient(env);
        // ARCHITECT: чужая и несуществующая сессия отвечают одинаково: 404 не подтверждает существование чужих
        // строк (§16.4). SessionRowSchema здесь не нужен — читаются два служебных поля.
        const session = await service
            .from("sessions")
            .select("id, user_id")
            .eq("id", query.data.sessionId)
            .maybeSingle();

        if (session.error !== null) throw session.error;

        if (session.data === null || session.data.user_id !== userId) {
            res.status(404).json(errorEnvelope("NOT_FOUND", res));
            return;
        }

        // ARCHITECT: уроки своей сессии читаются сервисным ключом после проверки владения сессией: их id —
        // фильтр для сообщений, а первый по убыванию — текущий урок, чей план показывает карточка цели.
        const lessons = await service
            .from("lessons")
            .select("id, plan, started_at")
            .eq("session_id", query.data.sessionId)
            .order("started_at", { ascending: false })
            .order("id", { ascending: false });

        if (lessons.error !== null) throw lessons.error;

        const lessonIds = (lessons.data ?? []).map((row) => row.id);
        // ARCHITECT: наружу уходит DTO плана: целевых слов в нём нет по конструкции (§16.6). Из документа
        // берётся и состояние: клиент показывает терминальную панель по closed, а не выводит его сам.
        const document = readLessonDocument(lessons.data?.[0]?.plan);
        const plan = document?.plan ?? null;
        // ARCHITECT: строки уроков сессии уходят аддитивным полем: по closed и wrapOffer клиент решает, висит
        // ли офер закрепления, а цель и правило показывает в списке уроков. Порядок — по возрастанию времени.
        const lessonRows = (lessons.data ?? [])
            .map((row) => {
                const lesson = readLessonDocument(row.plan);

                return {
                    id: row.id,
                    startedAt: row.started_at,
                    closed: lesson?.state?.closed === true,
                    // ARCHITECT: офер — факт состояния урока: без состояния он не висит, поэтому false.
                    wrapOffer: lesson?.state?.wrap_offer === true,
                    goal: lesson?.plan.goal ?? "",
                    rule: lesson?.plan.rule ?? "",
                };
            })
            .sort((left, right) =>
                left.startedAt < right.startedAt ? -1 : left.startedAt > right.startedAt ? 1 : 0
            );

        if (lessonIds.length === 0) {
            res.status(200).json({ messages: [], plan: null, lessons: [] });
            return;
        }

        // ARCHITECT: сообщения читаются пользовательским клиентом под RLS select-own, а фильтр по lesson_id
        // своей сессии — defense in depth поверх политики. Последние 50 берутся по убыванию и разворачиваются.
        const messages = await createUserClient(env, accessToken)
            .from("messages")
            .select("id, role, content, payload, created_at")
            .in("lesson_id", lessonIds)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(HISTORY_PAGE_LIMIT);

        if (messages.error !== null) throw messages.error;

        const rows = z.array(HistoryMessageRowSchema).safeParse(messages.data);

        if (!rows.success) throw rows.error;

        // ARCHITECT: срок паузы отдаётся вместе с историей: пауза переживает перезагрузку ленты, а клиент
        // показывает отсчёт, не догадываясь о нём сам (§ канон ТЗ-7).
        const moderation = await readModeration(service, userId);
        // ARCHITECT: счётчики шапки считает сервер: слова — из состояния урока, остаток — из квоты, ходы — по
        // цели урока и бюджету плана, поэтому подпись не расходится с закрытием.
        const limits = await readEntitlementLimits(service, userId);
        const counters = headerCounters(
            document?.state ?? null,
            limits.messagesLeft,
            limits.monthlyBudget - (await readMonthTokens(service, userId))
        );

        // При перезагрузке восстанавливаем только текущий урок. История сессии может содержать
        // несколько завершённых уроков, поэтому не берём произвольную последнюю карточку.
        const current = document?.state;
        const ordered = orderHistoryAsc(rows.data);
        let stage: StageDto | null = null;
        if (plan && current && (current.closed || current.pendingTask !== null)) {
            const index = ordered.findIndex(
                (row) => row.role === "assistant" && row.id === current.pendingTask?.messageId
            );
            const payload = current.closed ? null : ordered[index]?.payload;
            const parsedCards = ChatCardsSchema.safeParse(
                payload && typeof payload === "object" && "cards" in payload ? payload.cards : null
            );
            const cards = parsedCards.success ? parsedCards.data : null;
            const source = index > 0 ? ordered[index - 1] : null;
            stage = StageDtoSchema.parse(
                buildStage(current, {
                    goal: plan.goal,
                    rule: plan.rule,
                    messagesLeft: counters.messagesLeft,
                    studentText: source?.role === "user" ? source.content : "",
                    corrections: cards?.corrections ?? [],
                    quiz: cards?.quiz ?? null,
                    vocabWord: cards?.vocabWord ?? null,
                    pendingTask: current.closed ? null : current.pendingTask,
                    moderation: false,
                    wrapKind: current.closed ? "final" : null,
                    revealed: false,
                    quizCorrect: false,
                    ruleMastered: false,
                    hintsUsed: false,
                })
            );
        }
        res.status(200).json({
            ...(stage === null
                ? {}
                : {
                      stage,
                      pending: pendingView(current?.closed ? null : (current?.pendingTask ?? null)),
                  }),
            messages: ordered.map((row) => ({
                id: row.id,
                role: row.role,
                content: row.content,
                payload: row.payload,
                createdAt: row.created_at,
            })),
            // ARCHITECT: план урока отдаётся рядом с сообщениями тем же DTO, что у done (toLessonPlanDto):
            // карточка цели восстанавливается после перезагрузки без отдельного запроса, а клиентский readPlan
            // получает счётчики step/total/wordsDone/wordsTotal — без них стартовый кадр сцены не собрать.
            plan: plan === null ? null : toLessonPlanDto(plan, document?.state ?? null),
            // ARCHITECT: срок паузы — часть состояния чата: клиент блокирует композер по нему, а не по таймеру
            // в памяти вкладки.
            cooldownUntil: moderation.cooldown_until,
            // ARCHITECT: счётчики шапки — данные сервера: клиент их только показывает.
            wordsIntroduced: counters.wordsIntroduced,
            wordsTotal: counters.wordsTotal,
            wordsProduced: counters.wordsProduced,
            messagesLeft: counters.messagesLeft,
            turnsLeft: counters.turnsLeft,
            // ARCHITECT: строки уроков сессии — аддитивное поле: остальные поля конверта не меняются.
            lessons: lessonRows,
        });
    });

    /** Своя сессия по id из тела: чужая и несуществующая отвечают одинаково — 404 (§16.4). */
    const ownedSession = async (
        service: ServiceClient,
        userId: string,
        sessionId: string
    ): Promise<{
        readonly id: string;
        readonly tutor_id: string;
        readonly mode: string;
    } | null> => {
        const session = await service
            .from("sessions")
            .select("id, user_id, tutor_id, mode")
            .eq("id", sessionId)
            .maybeSingle();

        if (session.error !== null) throw session.error;

        const row = SessionRowSchema.safeParse(session.data);

        return row.success && row.data.user_id === userId ? row.data : null;
    };

    /** Последний урок сессии с разобранным документом: null — строки нет или форма чужая. */
    const latestLesson = async (service: ServiceClient, sessionId: string) => {
        const latest = await service
            .from("lessons")
            .select("id, plan")
            .eq("session_id", sessionId)
            .order("started_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (latest.error !== null) throw latest.error;

        const row = LessonRowSchema.safeParse(latest.data);

        return row.success
            ? { id: row.data.id, document: readLessonDocument(row.data.plan) }
            : null;
    };

    const practice = classroom({
        env,
        ownedSession,
        readModeration,
        writeModeration,
        cooldownSecondsLeft,
        readMonthTokens,
        readEntitlementLimits,
        releaseMessage,
        isQuotaExhausted,
        async start(db, userId, session) {
            const tutor = getTutorById(session.tutor_id);
            if (!tutor) return "FORBIDDEN";
            const quota = await reserveLesson(db, userId);
            if (quota) return quota;
            let created = false;
            try {
                const started = await startNextLesson(db, {
                    userId,
                    sessionId: session.id,
                    tutor,
                    mode: session.mode,
                });
                created = started !== null;
                return created ? null : "FORBIDDEN";
            } finally {
                if (!created) await releaseLesson(db, userId);
            }
        },
    });
    router.get("/practice", verify, historyLimiter, practice);
    router.post(
        "/practice",
        verify,
        (req, res, next) => {
            const limiter = ExerciseAction.safeParse(req.body?.action).success
                ? exerciseLimiter
                : burstLimiter;
            return limiter(req, res, next);
        },
        validateCsrf,
        practice
    );

    // ARCHITECT: новый урок внутри той же сессии: он начинается только когда предыдущий закрыт — иначе перебил
    // бы идущий урок. План ведёт дорожная карта, а в сообщения нового урока
    // пишутся приветствие и первое задание теми же билдерами, что при создании сессии.
    router.post(
        "/lesson",
        verify,
        lessonLimiter,
        validateCsrf,
        async (req: Request, res: Response) => {
            const userId = verifiedUserId(res);
            const parsed = LessonSessionSchema.safeParse(req.body);

            if (!parsed.success) {
                res.status(400).json(errorEnvelope("BAD_REQUEST", res));
                return;
            }

            const service = createServiceClient(env);
            const session = await ownedSession(service, userId, parsed.data.sessionId);

            if (session === null) {
                res.status(404).json(errorEnvelope("NOT_FOUND", res));
                return;
            }

            const latest = await latestLesson(service, session.id);
            const state = latest?.document?.state ?? null;

            // ARCHITECT: идущий урок не перебиваем: новый начинается только после закрытия или принятого офера.
            if (state === null || (state.closed !== true && state.wrap_offer !== true)) {
                res.status(409).json(errorEnvelope("LESSON_OPEN", res));
                return;
            }

            const tutor = getTutorById(session.tutor_id);

            if (tutor === undefined) {
                res.status(403).json(errorEnvelope("FORBIDDEN", res));
                return;
            }

            // ARCHITECT: резерв урока до вставки строки lessons: исчерпанный дневной или месячный кап отклоняет
            // старт кодом LESSON_QUOTA (или LESSON_QUOTA_MONTHLY), а новый урок не создаётся (§16.6). Проверки
            // владения сессией и открытого урока стоят выше, поэтому второй параллельный старт получает 409 до
            // резерва, а квота не расходуется на заведомо отклонённый запрос (§ ТЗ-30).
            const quota = await reserveLesson(service, userId);

            if (quota !== null) {
                res.status(429).json(errorEnvelope(quota, res));
                return;
            }

            // ARCHITECT: исключение после успешного резерва возвращает квоту: урок без строки lessons не должен
            // съедать урок дня (§ ТЗ-30).
            let started: Awaited<ReturnType<typeof startNextLesson>>;

            try {
                started = await startNextLesson(service, {
                    userId: userId,
                    sessionId: session.id,
                    tutor,
                    mode: session.mode,
                });
            } catch (error) {
                await releaseLesson(service, userId).catch(() => undefined);
                throw error;
            }

            if (started === null) {
                // ARCHITECT: урок не начался (нет профиля или результата теста) — резерв возвращаем, чтобы
                // неудачный старт не съедал квоту урока.
                await releaseLesson(service, userId).catch(() => undefined);
                res.status(403).json(errorEnvelope("FORBIDDEN", res));
                return;
            }

            res.status(201).json({
                sessionId: session.id,
                lessonId: started.lessonId,
                plan: toLessonPlanDto(started.plan, null),
            });
        }
    );

    router.post("/", verify, burstLimiter, validateCsrf, async (req: Request, res: Response) => {
        // ARCHITECT: личность уже проверена requireVerifiedUser; токен нужен чтениям под RLS (§16.5).
        const userId = verifiedUserId(res);
        const accessToken = verifiedAccessToken(res);
        const parsed = ChatRequestSchema.safeParse(req.body);

        if (!parsed.success) {
            res.status(400).json(errorEnvelope("BAD_REQUEST", res));
            return;
        }

        if (ai === null) {
            res.status(500).json(errorEnvelope("INTERNAL", res));
            return;
        }

        const service = createServiceClient(env);
        // ARCHITECT: владение сессией проверяет service-роль: чужая и несуществующая сессия отвечают
        // одинаково, поэтому существование чужих строк не подтверждается (§16.4).
        const session = await service
            .from("sessions")
            .select("id, user_id, tutor_id, mode")
            .eq("id", parsed.data.sessionId)
            .maybeSingle();

        if (session.error !== null) throw session.error;

        const sessionRow = SessionRowSchema.safeParse(session.data);

        if (!sessionRow.success || sessionRow.data.user_id !== userId) {
            res.status(403).json(errorEnvelope("FORBIDDEN", res));
            return;
        }

        // ARCHITECT: гейт теста уровня: без строки placement_results чат не начинается — уровень нужен
        // промпту, а «на глаз» его не выставляют (§16.2).
        const placement = await service
            .from("placement_results")
            .select("level")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(1)
            .maybeSingle();

        if (placement.error !== null) throw placement.error;

        const placementRow = PlacementRowSchema.safeParse(placement.data);

        if (!placementRow.success) {
            res.status(403).json(errorEnvelope("FORBIDDEN", res));
            return;
        }

        // ARCHITECT: персона берётся из каталога по tutor_id сессии: клиентский tutorId не принимается, а
        // неизвестный персонаж — аномалия строки сессии, поэтому отказ.
        const tutor = getTutorById(sessionRow.data.tutor_id);

        if (tutor === undefined) {
            res.status(403).json(errorEnvelope("FORBIDDEN", res));
            return;
        }
        const profile = await service
            .from("profiles")
            .select("locale, daily_minutes, preferences")
            .eq("id", userId)
            .maybeSingle();

        if (profile.error !== null) throw profile.error;

        const profileRow = ProfileRowSchema.safeParse(profile.data);

        if (!profileRow.success) throw profileRow.error;

        const preferences = PreferencesSchema.safeParse(profileRow.data.preferences);

        if (!preferences.success) throw preferences.error;

        const explanationLocale: ExplanationLocale =
            preferences.data.explanationLocale ?? profileRow.data.locale;
        // ARCHITECT: история читается под RLS пользовательским клиентом, а не service-ролью: лишних прав
        // на чтение у роутера нет. Вместе с репликами приходит викторина последнего ответа: по ней сервер
        // проверяет ответ, который клиент прислал со следующим ходом (§16.2).
        const history = await readHistory(env, accessToken, sessionRow.data.id);
        // ARCHITECT: маркер вырезается из текста ученика: своим сообщением нельзя подделать блок карточек.
        const message = stripCardsMarker(parsed.data.message);

        if (message === "") {
            // ARCHITECT: сообщение из одного маркера после вырезания пустое: сохранять нечего, и квоту оно не
            // расходует — проверка стоит до резерва (§16.6).
            res.status(400).json(errorEnvelope("BAD_REQUEST", res));
            return;
        }

        // ARCHITECT: закрытый урок не принимает ходов: отказ идёт до резерва квоты и до заказа модели, поэтому
        // ученик не платит за ход в завершённом уроке, а клиент получает терминальное состояние.
        if (await sessionLessonClosed(service, sessionRow.data.id)) {
            res.status(409).json(errorEnvelope("LESSON_CLOSED", res));
            return;
        }

        // ARCHITECT: пауза за грубость глобальна для пользователя: смена сессии и перезагрузка её не обходят.
        // Проверка стоит до резерва квоты и до заказа модели, поэтому ход в паузе не тратит ни сообщение, ни
        // токены, а срок паузы сообщениями не продлевается — он просто не переписывается (§ канон ТЗ-7).
        const moderationRow = await readModeration(service, userId);
        const pauseLeft = cooldownSecondsLeft(moderationRow.cooldown_until);

        if (pauseLeft > 0) {
            res.setHeader("Retry-After", String(pauseLeft));
            res.status(429).json(errorEnvelope("CHAT_COOLDOWN", res));
            return;
        }

        // ARCHITECT: классификация — серверный лексикон по нормализованному тексту: реплика ученика остаётся
        // данными, никакой динамической интерпретации нет. Модельный сигнал safety добавится после её ответа
        // и только к своей сессии: на квоту, владение и закрытие урока он не влияет (§16.8).
        const moderationLocale: ModerationLocale = explanationLocale;
        const verdict = classifyText(message, moderationLocale);
        const streakNow = nextInsultStreak(moderationRow.insult_streak, verdict);
        // ARCHITECT: третье оскорбление подряд обслуживает сервер: модель не вызывается вовсе (§ канон).
        const pauseTurn = verdict.insult && streakNow >= INSULT_LIMIT;
        // ARCHITECT: запретную тему сервер закрывает сам, не отдавая её модели: одна нейтральная строка.
        const redirectTurn = verdict.forbidden;

        // ARCHITECT: резерв до заказа модели: иначе параллельные сообщения обошли бы дневной лимит, а отказ
        // провайдера съедал бы квоту — её возвращает release_message. Остаток сообщений дня задаёт темпы урока,
        // поэтому резерв идёт до сборки промпта.
        const reserved = await service.rpc("reserve_message", { p_user_id: userId });

        if (reserved.error !== null) {
            // ARCHITECT: исчерпанный дневной лимит — 429: код RATE_LIMITED понимает фронтенд-адаптер,
            // отдельного кода квоты в конверте нет.
            if (isQuotaExhausted(reserved.error)) {
                res.status(429).json(errorEnvelope("RATE_LIMITED", res));
                return;
            }

            throw reserved.error;
        }

        const reserve = ReserveSchema.safeParse(reserved.data);

        if (!reserve.success) throw reserve.error;
        // ARCHITECT: урок приходит вместе с планом и состоянием движка: цель, правило, этап, темпы и слова
        // задаёт сервер, а не модель, поэтому урок идёт по одному плану от первого хода до итога.
        const lesson = await resolveLesson(service, {
            sessionId: sessionRow.data.id,
            userId: userId,
            dailyMinutes: profileRow.data.daily_minutes,
            level: placementRow.data.level,
            mode: sessionRow.data.mode,
            locale: explanationLocale,
        });
        const seeds = await recentSeeds(env, accessToken, userId);
        const tokensMonth = await readMonthTokens(service, userId);
        // ARCHITECT: бюджет плана читается вместе с квотой сообщений: терминал закрывает урок только когда
        // исчерпаны оба ресурса, а офер остаётся при живом бюджете (§16.2 — план с сервера).
        const limits = await readEntitlementLimits(service, userId);
        // ARCHITECT: незавершённый урок продолжается с сохранённого этапа: состояние берётся из jsonb, поэтому
        // повторного приветствия и второго первого хода не бывает (§спец. 3).
        const state =
            lesson.state ??
            buildLessonState({
                level: placementRow.data.level,
                mode: modeOf(sessionRow.data.mode),
                locale: explanationLocale,
                plan: lesson.plan,
                turnsLeft: Math.max(0, reserve.data.messages_remaining),
                excludeSeeds: seeds,
                lessonIndex: seeds.length,
            });

        const turnsLeft = turnsLeftFor({
            messagesRemaining: reserve.data.messages_remaining,
            tokensMonth,
            recent: state.recent_contexts,
            targetTurns: state.target_turns,
            turnIndex: state.turn_index,
            monthlyBudget: limits.monthlyBudget,
        });
        // ARCHITECT: просьбу сменить задание сервер видит по лексикону до модели, поэтому директива попадает в
        // промпт этого же хода; флаг модели доедет следующему ходу через состояние (§ канон ТЗ-7).
        // ARCHITECT: сигнал модерации прошлого хода (редирект запретной темы, смена задания от модели) доходит до
        // промпта следующего хода через state.moderation: сигнал модели приходит после сборки её же промпта (§ ТЗ-28).
        const directives = turnDirectives(
            state,
            turnsLeft,
            {
                ...state.moderation,
                changeTask: state.moderation.changeTask || verdict.changeTask,
                meta: verdict.meta,
            },
            lesson.plan.rule
        );
        // ARCHITECT: ход паузы и ход запретной темы обслуживает сервер: модель не вызывается вовсе, поэтому
        // токенов нет, а квота сообщения расходуется. Модерация урок не закрывает — он продолжается (§ канон).
        if ((pauseTurn || redirectTurn) && !directives.wrap) {
            const texts = moderationTexts(moderationLocale, directives.turnIndex);
            const replyId = randomUUID();
            // ARCHITECT: пауза ставится на 120 секунд и счётчик обнуляется: следующий оскорбительный ход начнёт
            // отсчёт заново. Запретная тема паузы не ставит — урок идёт обычным ходом (§ канон ТЗ-7).
            // ARCHITECT: срок паузы считается один раз: он и пишется в БД, и уходит клиенту в done, поэтому
            // отсчёт начинается сразу после хода, а не со следующей попытки отправки (§ канон ТЗ-8).
            const cooldownUntil = pauseTurn
                ? new Date(Date.now() + COOLDOWN_SECONDS * 1000).toISOString()
                : moderationRow.cooldown_until;

            await writeModeration(service, userId, {
                insultStreak: 0,
                cooldownUntil,
            });

            // ARCHITECT: открытая задача старше редиректа: пока она не закрыта, новое задание на редиректе не
            // выдаётся, иначе карточка редиректа затирала бы незакрытую задачу (§ ТЗ-29).
            const taskBefore = state.pendingTask;
            const word =
                state.words.find((item) => item.status !== "hidden") ?? directives.nextWord;
            const quiz =
                redirectTurn && directives.quizRequired && taskBefore === null
                    ? resolveLessonQuiz(state, null, directives.quizType, word)
                    : null;
            const nextPlan = redirectTurn
                ? advancePlan(lesson.plan, { studentMessage: message, hasError: false })
                : lesson.plan;
            const advanced = redirectTurn
                ? applyTurn(state, {
                      message,
                      previousMessage: previousMessageOf(history.messages),
                      hasError: false,
                      errorType: null,
                      quizCorrect: null,
                      introducedWord: null,
                      recognizedWord: null,
                      producedWord: producedWordIn(state.words, message),
                      pattern: null,
                      quizSentence: quiz === null ? null : quizSentenceOf(quiz),
                      tokens: 0,
                      // ARCHITECT: редирект живёт один ход: следующий промпт вернёт ученика к теме занятия.
                      redirect: true,
                      turnsLeft: turnsLeftFor({
                          messagesRemaining: reserve.data.messages_remaining,
                          tokensMonth,
                          recent: state.recent_contexts,
                          targetTurns: state.target_turns,
                          turnIndex: state.turn_index,
                          monthlyBudget: limits.monthlyBudget,
                      }),
                      // ARCHITECT: терминал решают фактические ресурсы: остаток сообщений дня и бюджет плана.
                      dailyRemaining: reserve.data.messages_remaining,
                      budgetLeft: limits.monthlyBudget - tokensMonth,
                  })
                : state;
            const nextState = redirectTurn
                ? await persistLesson(
                      service,
                      lesson.id,
                      nextPlan,
                      // ARCHITECT: открытую задачу редирект не затирает: новая задача только когда её нет.
                      taskBefore !== null
                          ? advanced
                          : quiz === null
                            ? closeTask(advanced)
                            : withPendingTask(advanced, quizTask(quiz, replyId))
                  )
                : state;
            const replyText = pauseTurn ? texts.cooldown : texts.redirect;
            const cards: Omit<ChatCards, "correctedMessage"> = {
                corrections: [],
                quiz,
                vocabWord: null,
                followUp: null,
                safety: null,
            };
            const saved = await service.from("messages").insert([
                {
                    id: randomUUID(),
                    lesson_id: lesson.id,
                    role: "user",
                    content: message,
                    payload: {},
                },
                {
                    id: replyId,
                    lesson_id: lesson.id,
                    role: "assistant",
                    content: replyText,
                    payload: {
                        cards,
                        usage: { promptTokens: 0, completionTokens: 0, model: "server" },
                        tutorId: tutor.id,
                        voiceId: tutor.voiceId,
                    },
                },
            ]);

            if (saved.error !== null) throw saved.error;

            res.status(200);

            for (const [name, value] of Object.entries(SSE_HEADERS)) res.setHeader(name, value);

            res.flushHeaders();
            // ARCHITECT: ход паузы и редиректа токенов не тратит, поэтому остаток бюджета — месячный расход.
            const budgetLeft = Math.max(0, limits.monthlyBudget - tokensMonth);
            const counters = headerCounters(nextState, reserve.data.messages_remaining, budgetLeft);
            // ARCHITECT: trace хода паузы и редиректа: викторину собрал сервер (или её нет), правок у сервера нет.
            const trace: TurnTrace = {
                stage: directives.stage,
                pacing: directives.pacing,
                quizSource: quiz === null ? "none" : "bank",
                quizReason: quiz === null ? "none" : "missing",
                corrSource: "none",
                corrReason: "none",
                wordDue: directives.wordDue,
                wrap: directives.wrap,
                offer: nextState.wrap_offer,
                closeArgument: directives.closeArgument,
                budgetLeft,
                turnsLeft: counters.turnsLeft,
            };

            // ARCHITECT: сцена хода модерации: пауза или редирект — tutorEvent moderation, ожидание none.
            const stage: StageDto = StageDtoSchema.parse(
                buildStage(nextState, {
                    goal: lesson.plan.goal,
                    rule: lesson.plan.rule,
                    messagesLeft: reserve.data.messages_remaining,
                    studentText: message,
                    corrections: [],
                    quiz,
                    vocabWord: null,
                    pendingTask: nextState.pendingTask,
                    moderation: true,
                    wrapKind: null,
                    revealed: false,
                    quizCorrect: false,
                    ruleMastered: false,
                    hintsUsed: false,
                })
            );

            logTurnTrace(lesson.id, directives.turnIndex, trace, null);

            writeSse(res, "done", {
                reply: replyText,
                // ARCHITECT: ход модерации задания не несёт: поле пустое, как и у итогового хода (§ ТЗ-18).
                task: null,
                taskTranslation: null,
                followUp: null,
                corrections: [],
                quiz,
                vocabWord: null,
                plan: toLessonPlanDto(nextPlan, nextState),
                cooldownUntil,
                ...counters,
                messageId: replyId,
                pending: pendingView(nextState.pendingTask),
                reveal: null,
                words: [],
                tutorId: tutor.id,
                voiceId: tutor.voiceId,
                stage,
                trace,
                usage: {
                    promptTokens: 0,
                    completionTokens: 0,
                    model: "server",
                    messagesRemaining: reserve.data.messages_remaining,
                },
            });
            res.end();
            return;
        }

        const pendingActivity = state.pendingTask;
        const currentId =
            pendingActivity?.messageId ??
            (history.activities.size === 1 ? history.openingId : null);
        const active = currentId ? history.activities.get(currentId) : null;
        const question = pendingActivity?.prompt ?? active?.prompt;
        const promptHistory = selectHistory(history.messages);
        if (question && !promptHistory.at(-1)?.content.includes(question)) {
            promptHistory.push({
                role: "assistant",
                content:
                    "[Current activity, context only] " + JSON.stringify(question.slice(0, 600)),
            });
        }
        const translateQuestion =
            Boolean(question) &&
            /(?:переведи(?:те)?(?: мне)?(?: этот| последний| свой| твой)? (?:вопрос|задание|его)|перевод (?:вопроса|задания)|не (?:понял[аи]?|понимаю) (?:твой |этот )?(?:вопрос|задание)|translate (?:the |your |this )?(?:question|task)|traduce (?:la )?(?:pregunta|tarea))/iu.test(
                message
            );
        const help =
            translateQuestion ||
            /(?:что (?:значит|означает)|как (?:будет|сказать)|what does .+ mean|qué significa)/iu.test(
                message
            );
        const taskBefore =
            pendingActivity ??
            (help && currentId && question ? openTask(currentId, question) : null);
        const translation = translateQuestion ? active?.translation : null;
        if (directives.wrap) {
            const replyId = randomUUID();
            const evaluate =
                taskBefore?.kind === "open" &&
                !help &&
                !verdict.meta &&
                !pauseTurn &&
                !redirectTurn &&
                !isMostlyCyrillic(message) &&
                reserve.data.messages_remaining > 0 &&
                tokensMonth < limits.monthlyBudget;
            const finalReply = evaluate
                ? await ai
                      .streamReply(
                          {
                              systemPrompt:
                                  buildSystemPrompt({
                                      tutor,
                                      mode: sessionRow.data.mode,
                                      level: placementRow.data.level,
                                      explanationLocale,
                                      autoCorrection: preferences.data.autoCorrection,
                                      history: history.messages,
                                      message,
                                      plan: lesson.plan,
                                      activity: activityAt(lesson.plan),
                                      perk: perkFor(lesson.plan),
                                      lesson: directives,
                                      turn: {
                                          phase: state.phase,
                                          task: taskBefore,
                                          cyrillic: false,
                                          start: false,
                                      },
                                  }) +
                                  "\nПроверь последний ответ на текущее задание. Дай короткую конкретную обратную связь. Без вопросов, новых заданий, слов, прощания и викторины. Верни correctedMessage по обычным правилам.",
                              history: promptHistory,
                              message,
                          },
                          () => {}
                      )
                      .catch(() => null)
                : null;
            const result = finalReply
                ? assessReply(
                      finalReply,
                      message,
                      explanationLocale,
                      preferences.data.autoCorrection,
                      false
                  )
                : null;
            const { usage, tokens } = finalReply
                ? await accountReply(service, userId, finalReply)
                : { usage: { promptTokens: 0, completionTokens: 0, model: "server" }, tokens: 0 };
            const corrections = result?.corrections ?? [];
            const error = result?.errorCorrection;
            const hasError = error != null;
            const nextPlan = advancePlan(lesson.plan, { studentMessage: message, hasError });
            const pendingBefore = state.pendingTask;
            const quizCorrectWrap =
                pendingBefore !== null &&
                pendingBefore.kind === "quiz" &&
                pendingBefore.messageId === history.quizId &&
                parsed.data.quizAnswer !== undefined &&
                !isMostlyCyrillic(message)
                    ? verifyQuizAnswer(history.lastQuiz, parsed.data.quizAnswer)
                    : null;
            const advanced = applyTurn(state, {
                message,
                previousMessage: previousMessageOf(history.messages),
                hasError,
                unevaluated: quizCorrectWrap === null && !result?.correctedSource,
                errorType: error?.errorType ?? null,
                quizCorrect: quizCorrectWrap,
                introducedWord: null,
                recognizedWord:
                    quizCorrectWrap === true ? quizWordIn(state.words, history.lastQuiz) : null,
                producedWord: help ? null : producedWordIn(state.words, message),
                pattern: error ? patternOf(error, result?.correctedSource ?? null) : null,
                quizSentence: null,
                tokens,
                turnsLeft: turnsLeftFor({
                    messagesRemaining: reserve.data.messages_remaining,
                    tokensMonth: tokensMonth + tokens,
                    recent: state.recent_contexts,
                    targetTurns: state.target_turns,
                    turnIndex: state.turn_index,
                    monthlyBudget: limits.monthlyBudget,
                }),
                dailyRemaining: reserve.data.messages_remaining,
                budgetLeft: limits.monthlyBudget - tokensMonth - tokens,
            });
            // ARCHITECT: тема следующего урока считается на момент финала: фактическая освоенность текущего урока и
            // история прошлых занятий, а не обещание карты на старте (§ ТЗ-31). История читается сервисным
            // клиентом, а текущий урок из неё исключается по id, чтобы закрепление не обещалось дважды.
            const roadmapHistory = await loadRoadmapLessons(service, {
                userId,
                level: placementRow.data.level,
                mode: modeOf(sessionRow.data.mode),
                locale: explanationLocale,
            });
            const pastLessons = roadmapHistory.filter((item) => item.id !== lesson.id);
            const nextPlanWithTopic: LessonPlan = {
                ...nextPlan,
                nextTopic: nextTopicAfter(
                    explanationLocale,
                    placementRow.data.level,
                    modeOf(sessionRow.data.mode),
                    nextPlan.rule,
                    advanced.rule.mastered,
                    pastLessons
                ),
            };
            const nextState = await persistLesson(
                service,
                lesson.id,
                nextPlanWithTopic,
                closeTask(advanced)
            );
            const wrappedWords = producedWordViews(nextState);
            const reaction = result
                ? sanitizeTutorProse(
                      tutorReaction(
                          stripFieldLabels(result.extracted.text),
                          [question ?? "", directives.frame],
                          directives.example
                      ),
                      null,
                      explanationLocale
                  ).reply
                : "";
            const feedback = error
                ? corrections
                      .map((c) => c.fragment + " → " + c.examples[0] + ". " + c.rule)
                      .join("\n")
                : (translation ??
                  (reaction && !NEUTRAL_LINES.some((line) => line === reaction)
                      ? reaction
                      : evaluate
                        ? {
                              ru: "Не удалось проверить последний ответ.",
                              en: "I couldn’t check the last answer.",
                              es: "No pude revisar la última respuesta.",
                          }[explanationLocale]
                        : ""));
            const replyText =
                (feedback ? feedback + "\n\n" : "") +
                wrapReply(
                    explanationLocale,
                    quizCorrectWrap,
                    revealText(history.lastQuiz),
                    verdict.meta
                );
            // ARCHITECT: модерация итогового хода считается так же, как обычного: пауза ставится на третьем
            // оскорблении подряд, а текст ответа остаётся серверными строками финала (§ ТЗ-6, шаг 0).
            const cooldownUntil = pauseTurn
                ? new Date(Date.now() + COOLDOWN_SECONDS * 1000).toISOString()
                : moderationRow.cooldown_until;

            if (pauseTurn || streakNow !== moderationRow.insult_streak)
                await writeModeration(service, userId, {
                    insultStreak: pauseTurn ? 0 : streakNow,
                    cooldownUntil,
                });
            const cards: Omit<ChatCards, "correctedMessage"> = {
                corrections,
                quiz: null,
                vocabWord: null,
                followUp: null,
                safety: null,
            };
            const saved = await service.from("messages").insert([
                {
                    id: randomUUID(),
                    lesson_id: lesson.id,
                    role: "user",
                    content: message,
                    payload: {},
                },
                {
                    id: replyId,
                    lesson_id: lesson.id,
                    role: "assistant",
                    content: replyText.slice(0, MESSAGE_MAX_CHARS),
                    payload: {
                        cards,
                        usage,
                        tutorId: tutor.id,
                        voiceId: tutor.voiceId,
                        words: wrappedWords,
                    },
                },
            ]);

            if (saved.error !== null) throw saved.error;

            res.status(200);

            for (const [name, value] of Object.entries(SSE_HEADERS)) res.setHeader(name, value);

            res.flushHeaders();

            const budgetLeft = Math.max(0, limits.monthlyBudget - tokensMonth - tokens);
            const counters = headerCounters(nextState, reserve.data.messages_remaining, budgetLeft);
            const trace: TurnTrace = {
                stage: directives.stage,
                pacing: directives.pacing,
                quizSource: "none",
                quizReason: "none",
                corrSource: "none",
                corrReason: "none",
                wordDue: directives.wordDue,
                wrap: directives.wrap,
                offer: nextState.wrap_offer,
                closeArgument: directives.closeArgument,
                budgetLeft,
                turnsLeft: counters.turnsLeft,
            };

            // ARCHITECT: сцена итогового хода: wrap, ожидание none, карточка wrap со словами урока.
            const stage: StageDto = StageDtoSchema.parse(
                buildStage(nextState, {
                    goal: lesson.plan.goal,
                    rule: lesson.plan.rule,
                    messagesLeft: reserve.data.messages_remaining,
                    studentText: message,
                    corrections,
                    quiz: null,
                    vocabWord: null,
                    pendingTask: nextState.pendingTask,
                    moderation: pauseTurn,
                    wrapKind: "final",
                    revealed: false,
                    quizCorrect: false,
                    ruleMastered: false,
                    hintsUsed: false,
                })
            );

            logTurnTrace(lesson.id, directives.turnIndex, trace, null);

            writeSse(res, "done", {
                reply: replyText,
                // ARCHITECT: итоговый ход задания не несёт: рамки в прозе нет, поле пустое (§ ТЗ-18).
                task: null,
                taskTranslation: null,
                followUp: null,
                corrections,
                quiz: null,
                vocabWord: null,
                plan: toLessonPlanDto(nextPlanWithTopic, nextState),
                cooldownUntil,
                ...counters,
                messageId: replyId,
                pending: pendingView(nextState.pendingTask),
                reveal: null,
                words: wrappedWords,
                tutorId: tutor.id,
                voiceId: tutor.voiceId,
                stage,
                trace,
                usage: {
                    ...usage,
                    messagesRemaining: reserve.data.messages_remaining,
                },
            });
            res.end();
            return;
        }
        // (§спец. 5).
        const cyrillic = help || isMostlyCyrillic(message);
        // Планируем переход до генерации: незакрытая карточка и новый шаг взаимоисключающие.
        const offTopic = isOffTopic(message);
        const quizCorrect =
            cyrillic ||
            parsed.data.quizAnswer === undefined ||
            state.pendingTask?.kind !== "quiz" ||
            state.pendingTask.messageId !== history.quizId
                ? null
                : verifyQuizAnswer(history.lastQuiz, parsed.data.quizAnswer);
        const attempt =
            taskBefore !== null && taskBefore.kind === "quiz" && quizCorrect !== null && !cyrillic
                ? judgeQuiz(history.lastQuiz, parsed.data.quizAnswer ?? "", taskBefore.attempts)
                : null;
        const quizClosed = attempt !== null && attempt.done;
        // ARCHITECT: открытая задача закрывается сама, если ученик три сообщения подряд отвечает не по сути
        // (§спец. 4), и закрывается ответом по сути.
        const openGaveUp =
            taskBefore !== null &&
            taskBefore.kind === "open" &&
            !help &&
            offTopic &&
            taskBefore.attempts + 1 >= MAX_OPEN_ATTEMPTS;
        const openSatisfied =
            taskBefore !== null &&
            taskBefore.kind === "open" &&
            !offTopic &&
            !cyrillic &&
            !verdict.meta;
        const closed = quizClosed || openGaveUp || openSatisfied;
        const blocked = taskBefore !== null && !closed;
        // ARCHITECT: первый ход урока — тот, где ученик ещё не писал: по нему модель приветствует в характере и
        // задаёт первый вопрос с выбором, а canned-приветствие C-6 заменяется модельным (§спец. 7).
        const startOfSession =
            state.turn_index === 0 && !history.messages.some((row) => row.role === "user");
        const systemPrompt = buildSystemPrompt({
            tutor,
            mode: sessionRow.data.mode,
            level: placementRow.data.level,
            explanationLocale,
            autoCorrection: preferences.data.autoCorrection,
            history: history.messages,
            message,
            plan: lesson.plan,
            activity: activityAt(lesson.plan),
            // ARCHITECT: фишку выбирает сервер по состоянию плана, а не модель: за ход их не больше одной.
            perk: perkFor(lesson.plan),
            lesson: directives,
            turn: {
                phase: state.phase,
                task: blocked ? taskBefore : null,
                cyrillic,
                start: startOfSession,
            },
        });

        // ARCHITECT: заголовки SSE выставляются до первого кадра: статус ошибки после начала потока уже не
        // отправить, поэтому все отказы проверены выше, а ошибки потока идут событием error.
        res.status(200);

        for (const [name, value] of Object.entries(SSE_HEADERS)) res.setHeader(name, value);

        res.flushHeaders();

        // ARCHITECT: обрыв клиента отменяет заказ модели и возвращает резерв: сервер не платит за ответ,
        // который никто не прочитал (§16.7).
        const abort = new AbortController();
        let finished = false;

        res.on("close", () => {
            if (!finished) abort.abort();
        });

        try {
            // ARCHITECT: согласно ТЗ-2b - НЕ пробрасывать сырые дельты. Вся обработка после полного ответа.
            const reply =
                translation && !verdict.insult
                    ? {
                          text: translation,
                          cardsJson: null,
                          model: "server",
                          usage: { promptTokens: 0, completionTokens: 0 },
                      }
                    : await ai.streamReply(
                          {
                              systemPrompt:
                                  systemPrompt +
                                  (translateQuestion
                                      ? "\nПереведи на язык объяснений только текущее задание из контекста. Сохрани пропуски. Не решай его."
                                      : help
                                        ? "\nОбъясни запрошенные слова в контексте текущего вопроса. Не меняй задание."
                                        : ""),
                              history: promptHistory,
                              message,
                              signal: abort.signal,
                          },
                          () => {} // ТЗ-2b: игнорируем дельты, только для совместимости с интерфейсом
                      );
            // ARCHITECT: маркера нет — ответ всё равно проходит через extractCardsFromText: модель иногда вываливает
            // JSON карточек обычным текстом, и он не должен попасть ни в ленту, ни в сохранённое сообщение.
            const {
                cards,
                extracted,
                correctedSource,
                built,
                corrections,
                errorCorrection,
                hasError,
            } = assessReply(
                reply,
                message,
                explanationLocale,
                !cyrillic && preferences.data.autoCorrection,
                directives.quizRequired
            );
            // ARCHITECT: модельный сигнал safety недоверенный и только добавляет срабатывание к серверному
            // лексикону. Предупреждение о паузе добавляет сервер, а не модель: строка детерминирована и
            // локализована, поэтому грубость видна ученику даже при молчащей модели (§ канон ТЗ-7).
            const verdictAfter = classify(message, moderationLocale, cards?.safety ?? null);
            const streakAfter = nextInsultStreak(moderationRow.insult_streak, verdictAfter);
            const paused = verdictAfter.insult && streakAfter >= INSULT_LIMIT;
            // ARCHITECT: canned-строка выбирается по номеру хода: два подряд хода модерации не повторяют текст.
            const texts = moderationTexts(moderationLocale, directives.turnIndex);
            const notice =
                paused === true
                    ? texts.cooldown
                    : verdictAfter.insult
                      ? insultWarning(texts, streakAfter)
                      : null;
            const reaction = tutorReaction(
                stripFieldLabels(extracted.text),
                [directives.frame, taskBefore?.prompt ?? ""],
                directives.example
            );
            let replyText = notice === null ? reaction : reaction + "\n" + notice;

            // ARCHITECT: счётчик и пауза пишутся только когда состояние изменилось: лишних записей нет, а пауза
            // ставится и тогда, когда оскорбление увидела модель (сервер уже вызвал её — вернуть ход нельзя).
            // ARCHITECT: срок паузы считается один раз: он и пишется в БД, и уходит клиенту в done, поэтому
            // отсчёт начинается сразу после хода, а не со следующей попытки отправки (§ канон ТЗ-8).
            const cooldownUntil = paused
                ? new Date(Date.now() + COOLDOWN_SECONDS * 1000).toISOString()
                : moderationRow.cooldown_until;

            if (paused || streakAfter !== moderationRow.insult_streak)
                await writeModeration(service, userId, {
                    insultStreak: paused ? 0 : streakAfter,
                    cooldownUntil,
                });

            const { tokens, usage } = await accountReply(service, userId, reply);
            // ARCHITECT: на ходу с ошибкой по правилу слово не вводится: исключение — FINAL, где переносить
            // слово уже некуда (§спец. 5).
            const wordGate = !hasError || directives.pacing === "FINAL";
            const lessonWord = directives.nextWord;
            const errorType = errorCorrection === null ? null : errorCorrection.errorType;
            const modelQuiz = cards === null ? null : cards.quiz;
            // ARCHITECT: просьбу сменить задание исполняет ротация типов: на этом же ходу квиз берёт тип из
            // ротации, а не из вида ошибки — иначе новый квиз повторял бы последний использованный тип (§ ТЗ-28).
            const requiredQuizType = verdictAfter.changeTask
                ? rotationAfter(state.last_activity_types)
                : nextQuizType(state, errorType);
            const quizWanted = !blocked && !cyrillic && (directives.quizRequired || hasError);

            // ARCHITECT: карточку после ошибки строит сервер по банку паттернов (patternOf → patternQuiz), а не по
            // предложению модели: так тренируется именно ошибка ученика, а не переписанное предложение (§ ТЗ-10).
            const pattern =
                errorCorrection === null ? null : patternOf(errorCorrection, correctedSource);
            const patternCard =
                pattern === null ? null : patternQuiz(state, pattern, requiredQuizType);
            // ARCHITECT: запасная цепочка — модельный квиз, иначе серверный по уже показанным словам. Скрытое
            // слово ради квиза больше не вводится: расписание слов ведёт движок, а не проверка (§5).
            const safeWithoutWord =
                modelQuiz !== null || quizWanted
                    ? resolveLessonQuiz(state, modelQuiz, requiredQuizType, null)
                    : null;
            const quizWord = lessonWord;
            // ARCHITECT: карточка слова — только на содержательном ходу: не по-русски, не мимо темы, не грубость,
            // не запретная тема и не финал. Иначе слово переносится на следующий ход (§ канон ТЗ-3).
            // Даже при открытой викторине учитываем уже прозвучавшее слово по расписанию.
            const wordAllowed =
                !cyrillic &&
                !offTopic &&
                !verdictAfter.insult &&
                !verdictAfter.forbidden &&
                !directives.wrap &&
                wordGate &&
                quizWord !== null;
            // ARCHITECT: карточку модели принимаем только на то слово урока, которое вводится этим ходом:
            // чужое слово заменяет серверная карточка, поэтому статус introduced ставится ровно за показанную
            // карточку, а не за упоминание слова в тексте (§5).
            const modelWord = quizWord === null ? null : (cards?.vocabWord ?? null);
            const onTargetWord =
                modelWord !== null &&
                quizWord !== null &&
                normalizeSentence(modelWord.term) === normalizeSentence(quizWord.word);
            // ARCHITECT: карточка идёт после употребления: репетитор обязан сам употребить слово в очищенной
            // реплике, иначе карточка была бы карточкой слова, которого ученик не слышал.
            const wordOnReply = quizWord !== null && wordInText(quizWord.word, replyText);
            const shownWord: VocabWord | null =
                !wordAllowed || quizWord === null || !wordOnReply
                    ? null
                    : onTargetWord && modelWord !== null
                      ? modelWord
                      : fallbackWordCard(quizWord);
            // ARCHITECT: викторину сервер строит по показанному слову, поэтому спойлера нет; скрытое слово сюда не
            // попадает — ради квиза оно не вводится.
            const quizFallbackWord = shownWord === null ? null : quizWord;
            // ARCHITECT: одна карточка на ход — из банка паттернов по ошибке либо серверная по показанному слову;
            // модельный followUp в сборке карточки больше не участвует (§ ТЗ-9).
            const baseCard: Quiz | null = cyrillic
                ? null
                : (patternCard ??
                  (modelQuiz !== null || quizWanted
                      ? (safeWithoutWord ??
                        resolveLessonQuiz(state, modelQuiz, requiredQuizType, quizFallbackWord))
                      : null));
            const requiredCard: Quiz | null = baseCard;
            // ARCHITECT: слово попадает в словарь в тот же момент, что и карточка: иначе карточка обещала бы
            // сохранение, которого не было. Частота карточек — расписание движка, а не шаг плана.

            // ARCHITECT: одна задача за раз: пока выданная задача не закрыта, новое задание не создаётся, а
            // вторая часть хода держится отложенной (§спец. 1, 2).
            // ARCHITECT: отложенная часть задачи лежит в её сообщении: ответ на викторину отпускает её клиенту.
            const taskPayload =
                taskBefore === null || attempt === null
                    ? null
                    : await readTaskMessage(service, taskBefore.messageId);
            const continuation = taskBefore?.continuation;
            const released =
                quizClosed && continuation
                    ? revealContinuation(continuation, attempt?.reveal ?? null)
                    : null;
            // ARCHITECT: упрощённый повтор — это та же задача: карточка проще, а задача остаётся открытой.
            // Отпущенная вторая часть уже сама по себе новое задание, поэтому карточку в этом ходу не выдаём.
            const shownQuiz: Quiz | null = withQuizTranslation(
                released !== null ? null : (attempt?.simplified ?? (blocked ? null : requiredCard)),
                explanationLocale
            );
            // ARCHITECT: эхо задания, карточки и рамки вырезается из прозы до сохранения и до отдачи: текст
            // задания живёт только в карточке или в серверной строке урока (§спец. 6, §16.8, § ТЗ-9).
            replyText = withoutTaskEcho(replyText, shownQuiz);
            replyText = stripFieldLabels(replyText);
            // ARCHITECT: открытую задачу хода пишет сервер по режиму урока: строка добавляется, когда карточки и
            // незакрытой задачи нет, ход не итоговый и ученик пишет по-английски (§ ТЗ-9).
            // ARCHITECT: задание хода — отдельный блок: рамка без перевода уходит полем task, перевод — полем
            // taskTranslation, поэтому проза репетитора остаётся только реакцией (§ ТЗ-18).
            const taskText =
                released?.task ??
                (shownQuiz === null && !blocked && !directives.wrap && !cyrillic
                    ? openTaskText(directives)
                    : null);
            const taskTranslation = released
                ? released.taskTranslation
                : taskText === null
                  ? null
                  : openTaskTranslation(directives, explanationLocale);
            // ARCHITECT: вторая часть хода и её отложенная строка серверные: модельный followUp не используется,
            // поэтому удержанной части нет (§ ТЗ-9).
            const followUpText: string | null = null;

            // ТЗ-2b: единая финальная санитизация прозы репетитора
            // Применяем все фильтры по порядку к replyText и followUpText
            const sanitized = sanitizeTutorProse(replyText, followUpText, explanationLocale);
            replyText = sanitized.reply;
            // После очистки не оставляем вторую, случайную команду из банка заглушек.
            if (NEUTRAL_LINES.some((line) => line === replyText)) {
                if (errorCorrection) replyText = errorCorrection.rule;
                else if (shownQuiz || blocked)
                    replyText = {
                        ru: "Продолжим практику.",
                        en: "Let’s practise.",
                        es: "Sigamos practicando.",
                    }[explanationLocale];
                else if (taskText)
                    replyText = { ru: "Теперь твоя очередь.", en: "Your turn.", es: "Tu turno." }[
                        explanationLocale
                    ];
            }
            if (translateQuestion && !notice && !verdictAfter.insult)
                replyText =
                    translation ??
                    (stripFieldLabels(extracted.text).trim().slice(0, 600) || replyText);
            const addedVocabWord =
                shownWord !== null && wordInText(shownWord.term, replyText)
                    ? await addVocabWord(service, userId, shownWord)
                    : false;

            // Флаги санитизации записываем только в trace как булевы
            const sanitizeTrace = {
                sanitizedProse: sanitized.sanitizedProse,
                sanitizedSummary: sanitized.sanitizedSummary,
                sanitizedDictionary: sanitized.sanitizedDictionary,
                sanitizedPersonality: sanitized.sanitizedPersonality,
            };

            const replyId = randomUUID();

            // ARCHITECT: состояние урока двигает сервер: метрики правила, статусы слов, этап и расписание
            // следующего слова считаются по фактам хода, поэтому их не подделать ответом (§16.8).
            const nextPlan = advancePlan(lesson.plan, { studentMessage: message, hasError });
            const advanced = applyTurn(state, {
                message,
                previousMessage: previousMessageOf(history.messages),
                hasError,
                unevaluated: help,
                errorType,
                quizCorrect,
                // ARCHITECT: статус introduced ставится только за реально показанную карточку: если слово не
                // доехало до клиента (не добавлено в словарь), счётчик «введено» его не считает (§ ТЗ-30).
                introducedWord: addedVocabWord && quizWord !== null ? quizWord.word : null,
                recognizedWord:
                    quizCorrect === true ? quizWordIn(state.words, history.lastQuiz) : null,
                producedWord: help ? null : producedWordIn(state.words, message),
                pattern,
                // ARCHITECT: флаги модерации достанутся следующему ходу: сигнал модели приходит после сборки её
                // промпта, поэтому директива редиректа и смены задания применяется следующим ходом (§ канон).
                changeTask: verdictAfter.changeTask,
                redirect: verdictAfter.forbidden,
                quizSentence: shownQuiz === null ? null : quizSentenceOf(shownQuiz),
                tokens,
                turnsLeft: turnsLeftFor({
                    messagesRemaining: reserve.data.messages_remaining,
                    tokensMonth: tokensMonth + tokens,
                    recent: [...state.recent_contexts, { text: message, tokens }],
                    targetTurns: state.target_turns,
                    turnIndex: state.turn_index,
                    monthlyBudget: limits.monthlyBudget,
                }),
                // ARCHITECT: терминал решают фактические ресурсы: остаток сообщений дня и бюджет плана после
                // списания токенов этого хода.
                dailyRemaining: reserve.data.messages_remaining,
                budgetLeft: limits.monthlyBudget - tokensMonth - tokens,
            });
            // ARCHITECT: задача следующего хода: продолжение открытой задачи, викторина из карточки или открытый
            // вопрос второй части. Задача живёт в состоянии, поэтому её переживает перезагрузка страницы (§спец. 1).
            // ARCHITECT: свободный текст, кириллица и служебный вопрос попытку не сжигают: счётчик задачи двигает
            // только оценённый промах, а сама задача остаётся той же (§ ТЗ-29).
            const preparedQuiz =
                shownQuiz === null
                    ? null
                    : {
                          ...quizTask(shownQuiz, replyId),
                          attempts: attempt?.attempts ?? 0,
                          continuation:
                              (attempt && continuation) ||
                              quizContinuation(state, pattern, quizWordIn(state.words, shownQuiz)),
                      };
            const persistedState: LessonState = blocked
                ? preparedQuiz !== null
                    ? withPendingTask(advanced, preparedQuiz)
                    : taskBefore !== null && taskBefore.kind === "open"
                      ? // ARCHITECT: открытая задача закрывается сама после третьего не-ответа (§спец. 4): её
                        // счётчик растёт и на свободном тексте — это не попытка викторины.
                        withPendingTask(advanced, help ? taskBefore : withAttempt(taskBefore))
                      : attempt !== null && !attempt.done
                        ? bumpTaskAttempts(advanced, attempt.attempts)
                        : advanced
                : preparedQuiz !== null
                  ? withPendingTask(advanced, preparedQuiz)
                  : taskText !== null
                    ? // ARCHITECT: открытая задача сервера живёт в том же сообщении: её id — id реплики, поэтому
                      // ответ на неё закрывает эту же задачу, а промптом идёт рамка без перевода (§ ТЗ-9, ТЗ-18).
                      withPendingTask(advanced, openTask(replyId, released?.prompt ?? taskText))
                    : closeTask(advanced);
            const nextState = await persistLesson(service, lesson.id, nextPlan, persistedState);
            // ARCHITECT: состояние викторины пишется в payload её сообщения: повторное прохождение после ответа
            // невозможно, а после перезагрузки ленты видно, что ответ уже дан (§спец. 9).
            if (attempt !== null && taskBefore !== null && taskPayload !== null)
                await writeQuizPayload(
                    service,
                    taskBefore.messageId,
                    taskPayload.payload,
                    {
                        answered: attempt.done,
                        selected: parsed.data.quizAnswer ?? null,
                        correct: attempt.correct,
                        attempts: attempt.attempts,
                        revealed: attempt.reveal !== null,
                    },
                    null
                );

            const payloadCards: Omit<ChatCards, "correctedMessage"> = {
                corrections,
                quiz: shownQuiz,
                vocabWord: addedVocabWord ? shownWord : null,
                followUp: followUpText,
                safety: cards?.safety ?? null,
            };
            const wrappedWords = directives.wrap ? producedWordViews(nextState) : [];
            // ARCHITECT: состав payload собирается заранее: jsonb принимает только объект Json, а условные поля
            // внутри литерала дают optional-типы, которые в Json не входят (§16.13).
            const replyPayload: {
                cards: Omit<ChatCards, "correctedMessage">;
                usage: typeof usage;
                voiceId: string;
                tutorId: string;
                words?: LessonWordView[];
                task?: string;
                taskTranslation?: string;
            } = { cards: payloadCards, usage, tutorId: tutor.id, voiceId: tutor.voiceId };

            if (wrappedWords.length > 0) replyPayload.words = wrappedWords;

            // ARCHITECT: задание и перевод сохраняются рядом с карточками: после перезагрузки ленты блок задания
            // и кнопка перевода восстанавливаются тем же payload (§ ТЗ-18).
            if (taskText !== null) replyPayload.task = taskText;
            if (taskTranslation !== null) replyPayload.taskTranslation = taskTranslation;

            const saved = await service.from("messages").insert([
                // ARCHITECT: payload у сообщения ученика задан явно: в пакетной вставке PostgREST колонка
                // одна на все строки, поэтому дефолт не подставился бы и NOT NULL отклонил бы строку.
                {
                    id: randomUUID(),
                    lesson_id: lesson.id,
                    role: "user",
                    content: message,
                    payload: {},
                },
                {
                    // ARCHITECT: id ответа задаёт сервер: он уходит клиенту в событии done, и по нему клиент
                    // отправляет ответ викторины отдельным вызовом (§спец. 3).
                    id: replyId,
                    lesson_id: lesson.id,
                    role: "assistant",
                    content: replyText.slice(0, MESSAGE_MAX_CHARS),
                    // ARCHITECT: профиль голоса сохраняется вместе с карточками: после перезагрузки ленты
                    // кнопка озвучки восстанавливается по тому же значению каталога. Карточки — уже итоговые:
                    // в них входят собранные сервером слово и викторина.
                    payload: replyPayload,
                },
            ]);

            if (saved.error !== null) throw saved.error;

            // ARCHITECT: на первом ходу canned-приветствие C-6 заменяется модельным: строка удаляется только
            // после успешного ответа, поэтому при отказе модели приветствие остаётся как fallback (§спец. 7).
            if (startOfSession && history.greetingId !== null) {
                const removed = await service
                    .from("messages")
                    .delete()
                    .eq("id", history.greetingId);

                if (removed.error !== null) throw removed.error;
            }

            // ARCHITECT: trace хода — источник и причина викторины и правок, режим, слово и итог: диагностика
            // без текста сообщений. Источники считают чистые классификаторы движка, поэтому логика не дублируется.
            const quizInfo = quizTrace(state, {
                shown: shownQuiz,
                modelQuiz,
                patternCard,
                fallbackWord: quizFallbackWord,
                required: quizWanted || directives.quizRequired,
            });
            const corrInfo = correctionTrace({
                count: corrections.length,
                cyrillic,
                // ARCHITECT: спасённое из сырого JSON предложение — тот же источник правок, что и карточки модели.
                hasCards: cards !== null || correctedSource !== null,
                reason: built?.reason ?? null,
            });
            // ARCHITECT: остаток бюджета и ходов — те же числа, что уходят шапке: диагностика не расходится с UI.
            const budgetLeft = Math.max(0, limits.monthlyBudget - tokensMonth - tokens);
            const counters = headerCounters(nextState, reserve.data.messages_remaining, budgetLeft);
            const trace: TurnTrace = {
                stage: directives.stage,
                pacing: directives.pacing,
                quizSource: quizInfo.source,
                quizReason: quizInfo.reason,
                corrSource: corrInfo.source,
                corrReason: corrInfo.reason,
                wordDue: directives.wordDue,
                wrap: directives.wrap,
                offer: nextState.wrap_offer,
                closeArgument: directives.closeArgument,
                budgetLeft,
                turnsLeft: counters.turnsLeft,
                // ТЗ-2b: флаги санитизации только как булевы в trace
                ...sanitizeTrace,
            };
            // ARCHITECT: сцена собирается из авторитетного серверного состояния после хода и уже очищенных
            // блоков, а не из вывода модели (§16.2). Результат валидируется строгой схемой перед отправкой.
            const stageContext: StageContext = {
                goal: lesson.plan.goal,
                rule: lesson.plan.rule,
                messagesLeft: reserve.data.messages_remaining,
                studentText: message,
                corrections: payloadCards.corrections,
                quiz:
                    payloadCards.quiz ??
                    (blocked &&
                    taskBefore?.kind === "quiz" &&
                    history.quizId === taskBefore.messageId
                        ? history.lastQuiz
                        : null),
                vocabWord: payloadCards.vocabWord,
                pendingTask: nextState.pendingTask,
                moderation: paused,
                wrapKind: nextState.closed ? "final" : null,
                revealed: attempt !== null && attempt.reveal !== null,
                quizCorrect: quizCorrect === true,
                ruleMastered: !state.rule.mastered && nextState.rule.mastered,
                hintsUsed: corrInfo.source === "hints",
            };
            const stage: StageDto = StageDtoSchema.parse(buildStage(nextState, stageContext));

            // ARCHITECT: trace уходит клиенту аддитивным полем done: контракт не меняется, поле только добавляется.
            const done: ChatDonePayload & { readonly trace: TurnTrace } & {
                readonly stage?: StageDto;
                readonly tutorId: string;
            } = {
                reply: replyText,
                // ARCHITECT: задание и перевод уходят отдельными полями: проза репетитора — только реакция
                // (§ ТЗ-18).
                task: taskText,
                taskTranslation,
                // ARCHITECT: вторая часть необязательна: без неё ход остаётся одним сообщением (§16.8).
                followUp: followUpText,
                // ARCHITECT: ответ без карточек отдаётся пустыми блоками: клиент рисует текст, а не ошибку.
                corrections: payloadCards.corrections,
                quiz: payloadCards.quiz,
                vocabWord: payloadCards.vocabWord,
                plan: toLessonPlanDto(nextPlan, nextState),
                cooldownUntil,
                ...counters,
                // ARCHITECT: id ответа нужен клиенту, чтобы отправить ответ викторины отдельным вызовом.
                messageId: replyId,
                pending: pendingView(nextState.pendingTask),
                // ARCHITECT: раскрытый верный ответ приходит только после исчерпания попыток (§спец. 3).
                reveal: attempt === null ? null : attempt.reveal,
                // ARCHITECT: блок слов итогового хода: слово, значение и статус. До WRAP целевые слова наружу
                // не уходят — в этом и единственный момент, когда список раскрывается (§16.6).
                words: wrappedWords,
                tutorId: tutor.id,
                voiceId: tutor.voiceId,
                trace,
                stage,
                usage: { ...usage, messagesRemaining: reserve.data.messages_remaining },
            };

            logTurnTrace(lesson.id, directives.turnIndex, trace, cards?.safety ?? null);
            // ARCHITECT: клиенту уходит уже очищенный текст одной финальной delta, затем done: сырые дельты
            // модели не пробрасываются, поэтому запрещённая проза не мелькает в потоке (§16.8).
            writeSse(res, "delta", { text: replyText });
            writeSse(res, "done", done);
        } catch (error) {
            // ARCHITECT: отказ, обрыв и битый ответ возвращают резерв, а прерванная пара сообщений не
            // сохраняется: клиент повторит отправку и получит новый ответ (§16.9). Причина сбоя наружу не
            // уходит — только код: в потоке он идёт событием, а до начала потока — конвертом ошибки.
            await releaseMessage(service, userId).catch(() => undefined);

            // ARCHITECT: конфликт записи состояния — не сбой сервера: параллельный ход уже двинул урок, поэтому
            // клиент получает 409 и перечитывает историю, а не общий 500 (§ ТЗ-30).
            const conflict = error instanceof Error && error.message === "LESSON_CONFLICT";

            if (!abort.signal.aborted) {
                if (conflict) {
                    if (res.headersSent) writeSse(res, "error", { code: "LESSON_CONFLICT" });
                    else res.status(409).json(errorEnvelope("LESSON_CONFLICT", res));
                } else if (res.headersSent) writeSse(res, "error", { code: "INTERNAL" });
                else res.status(500).json(errorEnvelope("INTERNAL", res));
            }
        } finally {
            finished = true;
            res.end();
        }
    });

    // ARCHITECT: ответ на викторину — отдельный вызов: сообщение он не расходует (ход уже оплачен), но порядок
    // тот же, что у отправки: лимитер, CSRF, проверка владения, сверка с сохранённым ответом (§16.2, §16.7).
    router.post(
        "/quiz-answer",
        verify,
        quizLimiter,
        validateCsrf,
        async (req: Request, res: Response) => {
            const userId = verifiedUserId(res);
            const parsed = QuizAnswerRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                res.status(400).json(errorEnvelope("BAD_REQUEST", res));
                return;
            }

            const service = createServiceClient(env);
            // ARCHITECT: сообщение читается вместе с владельцем сессии: чужая и несуществующая строка отвечают
            // одинаково, поэтому существование чужих викторин не подтверждается (§16.4).
            const row = await service
                .from("messages")
                .select("lesson_id, payload, lessons!inner(session_id, sessions!inner(user_id))")
                .eq("id", parsed.data.messageId)
                .maybeSingle();

            if (row.error !== null) throw row.error;

            const record = row.data as TaskMessageRow | null;

            if (record === null || record.lessons.sessions.user_id !== userId) {
                res.status(404).json(errorEnvelope("NOT_FOUND", res));
                return;
            }

            const raw = record.payload;
            const cards = ChatCardsSchema.safeParse(
                typeof raw === "object" && raw !== null
                    ? (raw as { readonly cards?: unknown }).cards
                    : undefined
            );
            const quiz = cards.success ? cards.data.quiz : null;
            const quizState = readQuizState(raw);

            // ARCHITECT: повторное прохождение невозможно: ответ уже дан или карточки в сообщении нет (§спец. 9).
            if (quiz === null || (quizState !== null && quizState.answered)) {
                res.status(400).json(errorEnvelope("BAD_REQUEST", res));
                return;
            }

            const lessonRow = await service
                .from("lessons")
                .select("plan")
                .eq("id", record.lesson_id)
                .maybeSingle();

            if (lessonRow.error !== null) throw lessonRow.error;

            const document = readLessonDocument(lessonRow.data?.plan);

            if (document === null || document.state === null) {
                res.status(400).json(errorEnvelope("BAD_REQUEST", res));
                return;
            }
            // ARCHITECT: ответ принимается только на текущую задачу: карточка старой или чужой по задаче
            // викторины состояние не двигает (§ ТЗ-29).
            if (
                document.state.closed ||
                document.state.pendingTask?.kind !== "quiz" ||
                document.state.pendingTask.messageId !== parsed.data.messageId
            ) {
                res.status(400).json(errorEnvelope("BAD_REQUEST", res));
                return;
            }

            const result = judgeQuiz(quiz, parsed.data.answer, quizState?.attempts ?? 0);
            const state = document.state;
            const correction = cards.success ? cards.data.corrections[0] : undefined;
            const pattern = correction
                ? patternOf(
                      {
                          before: correction.fragment,
                          after: correction.examples[0] ?? "",
                          errorType: correction.errorType,
                      },
                      null
                  )
                : null;
            const next = result.done
                ? revealContinuation(
                      document.state.pendingTask.continuation ??
                          quizContinuation(state, pattern, quizWordIn(state.words, quiz)),
                      result.reveal
                  )
                : null;
            const released = null;
            const updatedPayload = withoutHeld(raw as Record<string, unknown>);
            if (next !== null) {
                updatedPayload.task = next.task;
                updatedPayload.taskTranslation = next.taskTranslation;
            }
            // ARCHITECT: состояние пишется до ответа клиенту: иначе повтор запроса выглядел бы новой попыткой, а
            // удержанная часть могла бы уйти дважды (§спец. 3, 9).
            await writeQuizPayload(
                service,
                parsed.data.messageId,
                updatedPayload,
                {
                    answered: result.done,
                    selected: parsed.data.answer,
                    correct: result.correct,
                    attempts: result.attempts,
                    revealed: result.reveal !== null,
                },
                result.simplified
            );

            // ARCHITECT: конфликт записи состояния (параллельный ответ) отвечает 409, а не общим 500: клиент
            // перечитывает историю и видит уже принятый ответ (§ ТЗ-30).
            try {
                const nextState =
                    next !== null
                        ? withPendingTask(
                              recordQuizOutcome(state, quiz, result.correct),
                              openTask(parsed.data.messageId, next.prompt)
                          )
                        : bumpTaskAttempts(
                              {
                                  ...state,
                                  pendingTask: {
                                      ...document.state.pendingTask,
                                      ...quizTask(result.simplified ?? quiz, parsed.data.messageId),
                                  },
                              },
                              result.attempts
                          );
                await persistLesson(service, record.lesson_id, document.plan, nextState);
            } catch (error) {
                if (error instanceof Error && error.message === "LESSON_CONFLICT") {
                    res.status(409).json(errorEnvelope("LESSON_CONFLICT", res));
                    return;
                }

                throw error;
            }

            const answer: QuizAnswerPayload = {
                correct: result.correct,
                quiz: result.simplified,
                task: next?.task ?? null,
                taskTranslation: next?.taskTranslation ?? null,
                released,
                reveal: result.reveal,
            };

            res.status(200).json(answer);
        }
    );

    return router;
}
