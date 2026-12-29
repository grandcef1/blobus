// ARCHITECT: движок урока — состояние (jsonb lessons.plan) и правила хода: этапы, pacing, слова, викторины,
// метрики правила. Модель не решает ни один из переходов: ей отдаются готовые директивы (§16.8), а статусы
// слов, счётчики и проверка ответа викторины считаются здесь по фактам хода, а не по ответу клиента.
// ARCHITECT: документ урока в jsonb — { plan, state }: план (C-10) отвечает за карточку цели, состояние — за
// ход урока. Разбор терпит и старую плоскую форму плана: строку, записанную приветствием, читаем как план без
// состояния, поэтому прогресс не теряется.
import { patternLabel } from "./practice.ts";
import { z } from "zod";

import type {
    Correction,
    Quiz,
    StageAnnotation,
    StageAnnotationSpan,
    StageCard,
    StageDto,
    StageExpects,
    StageQuizCard,
    StageTutorEvent,
    StageWrapSummary,
    VocabWord,
} from "./contract.ts";
import { lessonActivity } from "./lessonActivities.ts";
import {
    ACTIVITY_TYPES,
    GAP_FILL_FUNCTION_WORDS,
    patternBank,
    pickSeed,
    quizBank,
    sceneById,
    seedPosition,
    twistFor,
    wordExample,
    wordMeaning,
} from "./lessonCatalog.ts";
import type { ActivityType, ContextTag } from "./lessonCatalog.ts";
import { LESSON_LEVELS, LESSON_MODES, readLessonPlan } from "./lessonPlan.ts";
import type { LessonLevel, LessonMode, LessonPlan, PlanLocale } from "./lessonPlan.ts";

/** Этапы урока: старт, крючок, разминка, практика, проверка, проверочные ответы, итог. */
export const LESSON_STAGES = ["S0", "S1", "S2", "S3", "S4", "S5", "S6"] as const;
export type LessonStage = (typeof LESSON_STAGES)[number];

/** Режим темпа: остаток ходов считает сервер, модель только следует ему. */
export const PACING_MODES = ["NORMAL", "TIGHT", "FINAL", "LAST"] as const;
export type PacingMode = (typeof PACING_MODES)[number];

/** Статус слова: скрыто, показано карточкой, узнано в викторине, употреблено самим учеником. */
export const LESSON_WORD_STATUSES = ["hidden", "introduced", "recognized", "produced"] as const;
export type LessonWordStatus = (typeof LESSON_WORD_STATUSES)[number];

/** Вид ошибки: время, форма, порядок слов, выбор слова — по нему выбирается тип викторины. */
export const LESSON_ERROR_TYPES = ["tense", "form", "order", "lexis"] as const;
export type LessonErrorType = (typeof LESSON_ERROR_TYPES)[number];

/** Вид активной задачи: викторина с проверкой или открытый вопрос своими словами. */
export const TASK_KINDS = ["quiz", "open"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/** Фаза хода: ждём ответ на открытую задачу или ответ на викторину. */
export const TURN_PHASES = ["awaiting_user", "awaiting_quiz"] as const;
export type TurnPhase = (typeof TURN_PHASES)[number];

/** Тональность сообщения ученика глазами модели: сигнал модерации, а не решение о наказании. */
export const MODEL_SAFETY_TONES = ["neutral", "insult"] as const;
/** Тема сообщения глазами модели: forbidden — политика и то, что карается законом. */
export const MODEL_SAFETY_TOPICS = ["neutral", "forbidden"] as const;

// ARCHITECT: сигнал модели — недоверенный вход (§16.8): strict-схема с дефолтами, а влияние только на модерацию
// собственной сессии. На квоту, роль, владение и закрытие урока он не влияет — это решает сервер, и лексикон
// сервера приоритетнее: «отговорить» сервер от детекта модель не может.
/** Сигнал модерации в ответе модели: тональность, тема и просьба сменить задание. */
export const ModelSafetySchema = z.strictObject({
    tone: z.enum(MODEL_SAFETY_TONES).default("neutral"),
    topic: z.enum(MODEL_SAFETY_TOPICS).default("neutral"),
    changeTask: z.boolean().default(false),
});

export type ModelSafety = z.infer<typeof ModelSafetySchema>;

// ARCHITECT: тип-алиас, а не интерфейс: неявную индексную подпись получают только объектные типы, поэтому
// флаги модерации кладутся в jsonb без приведения типов (§5.3, §16.13).
/** Модерация хода: редирект запретной темы, просьба сменить задание и служебный вопрос ученика. */
export type LessonModeration = {
    readonly redirect: boolean;
    readonly changeTask: boolean;
    /** Служебный вопрос («что дальше», «не понял»): ход начинается с прямого ответа. */
    readonly meta?: boolean;
};

/** Ход без модерации: обычный урок. */
const NO_MODERATION: LessonModeration = { redirect: false, changeTask: false, meta: false };

/** Активная задача хода: одна за раз, её id — сообщение с карточкой викторины или с вопросом. */
export type PendingTask = {
    readonly kind: TaskKind;
    readonly messageId: string;
    readonly prompt: string;
    readonly attempts: number;
    /** Тип викторины: у открытой задачи его нет. */
    readonly quizType: ActivityType | null;
    /** Продолжение живёт только на сервере до решения упражнения. */
    readonly continuation?: { readonly prompt: string; readonly taskTranslation: string | null };
};

// ARCHITECT: тип алиасом, а не интерфейсом: неявную индексную подпись получают только объектные типы, поэтому
// задача кладётся в jsonb без приведения типов (§5.3).
/** Задача из jsonb: битая форма — null, состояние читается как «задачи нет». */
export const PendingTaskSchema = z.strictObject({
    kind: z.enum(TASK_KINDS),
    messageId: z.uuid(),
    prompt: z.string().max(300),
    attempts: z.number().int().min(0).max(9),
    quizType: z.enum(ACTIVITY_TYPES).nullable(),
    continuation: z
        .strictObject({
            prompt: z.string().min(1).max(300),
            taskTranslation: z.string().min(1).max(300).nullable(),
        })
        .optional(),
});

/** Выбор обязателен не реже каждого третьего задания (§спец. 8). */
export const CHOICE_EVERY_TASKS = 3;

/** Слов урока ровно пять: меньше — не урок, больше — не осилить за занятие. */
export const LESSON_WORD_COUNT = 5;
/** Правило освоено по четырём верным применениям и двум последним верным подряд. */
export const RULE_MASTERY_TOTAL = 4;
export const RULE_MASTERY_STREAK = 2;
/** Жёсткий потолок урока: дальше идёт только итог, сколько бы квоты ни осталось. */
export const MAX_LESSON_TURNS = 18;
/** Границы целевого размера урока: меньше шести ходов — не урок, больше потолка — за пределами урока. */
export const MIN_LESSON_TURNS = 6;
/** Цель урока по умолчанию: 14 ходов — привычная длина занятия. */
export const DEFAULT_LESSON_TURNS = 14;
/** Первый ход — крючок, дальше два хода разминки. */
export const HOOK_TURNS = 1;
export const PRIME_TURNS = 2;
/** В S5 ход считается проверенным после двух верных ответов. */
export const CHECKS_IN_REVIEW = 2;
/** Викторина нужна не реже двух ходов из трёх: за десять ходов их не меньше шести. */
export const QUIZ_EVERY_TURNS = 3;
/** В состояние складываются три последних контекста: разные предложения и оценка расхода. */
export const RECENT_CONTEXT_LIMIT = 3;
/** Сколько предложений викторин запоминается в уроке: одно предложение не звучит дважды. */
export const USED_QUIZ_LIMIT = 12;
/** Сколько паттернов можно пометить слабыми за урок. */
export const WEAK_PATTERN_LIMIT = 3;
// ARCHITECT: ключ паттерна обрезается до схемной длины: длинный rule из истории не ломает чтение состояния,
// иначе строка jsonb считалась бы битой и урок сбрасывался бы целиком (§16.13).
export const PATTERN_KEY_MAX = 120;
/** Слов в реплике, ниже которых она не считается ответом по правилу: «ok» метрики не двигает. */
export const MIN_RULE_ANSWER_WORDS = 2;
/** Оценка расхода на ход, пока истории нет. */
export const TOKENS_PER_TURN_ESTIMATE = 900;
export const TOKENS_ESTIMATE_FACTOR = 1.2;
// ARCHITECT: бюджет плана живёт в entitlements.monthly_token_budget; константа — только fallback, когда строки
// лимитов нет вовсе. Токены — внутренний предохранитель, а не пользовательская квота: наружу уходят уроки и
// сообщения (dailyLessons/monthlyLessons/dailyMessages), а остаток токенов не показывается ни в шапке, ни в
// turnsLeftFor — он лишь жёстко обнуляет ходы, когда бюджет плана исчерпан.
export const MONTHLY_TOKEN_BUDGET = 300_000;
/** В FINAL одно предложение викторины может нести два слова — больше не вводится за ход. */
export const FINAL_WORDS_PER_TURN = 2;

/** Лимиты длины хода: первая часть (разбор) и вторая (активность) — по режиму темпа. */
export const WORD_LIMITS: Record<PacingMode, { readonly first: number; readonly follow: number }> =
    {
        NORMAL: { first: 40, follow: 50 },
        TIGHT: { first: 25, follow: 35 },
        FINAL: { first: 15, follow: 25 },
        // ARCHITECT: LAST — «по строке»: подводка и следующий шаг пишутся одной строкой каждая.
        LAST: { first: 12, follow: 12 },
    };

/** Слово урока со статусом: значение и пример приходят из каталога, поэтому карточка и словарь совпадают. */
export type LessonWord = {
    readonly word: string;
    readonly meaning: string;
    readonly example: string;
    readonly status: LessonWordStatus;
    readonly cardShown?: boolean;
};

/** Последний ход в сжатом виде: текст — для правила «разные предложения», расход — для оценки темпа. */
export type RecentContext = {
    readonly text: string;
    readonly tokens: number;
};

/** Метрики правила: сколько верных в разных предложениях, серия и открытая ошибка. */
export type LessonRuleState = {
    readonly correct_total: number;
    readonly correct_streak: number;
    readonly mastered: boolean;
    /** Открытая ошибка: вид, счётчик повторов того же паттерна и сам паттерн (по нему ловится повтор, § ТЗ-30). */
    readonly open_error: {
        readonly type: LessonErrorType;
        readonly count: number;
        readonly pattern: string | null;
    } | null;
};

/** Состояние урока целиком: то, что лежит в lessons.plan.state. */
export type LessonState = {
    readonly version: 2;
    /**
     * Ревизия состояния: растёт на каждой записи, а запись идёт с фильтром по прежней rev. Параллельный ход
     * получает пустое обновление и конфликт вместо тихой потери (§ ТЗ-30).
     */
    readonly rev: number;
    readonly stage: LessonStage;
    readonly turn_index: number;
    readonly turns_left: number;
    readonly pacing_mode: PacingMode;
    readonly rule: LessonRuleState;
    readonly words: LessonWord[];
    readonly next_word_due: number;
    readonly next_activity_type: ActivityType;
    readonly last_activity_types: ActivityType[];
    readonly recent_contexts: RecentContext[];
    readonly seed: string;
    /** Режим урока: по нему сервер выбирает открытую задачу хода и её перевод (§ ТЗ-9). */
    readonly mode: LessonMode;
    /** Язык объяснений: на нём выводится перевод открытой задачи. */
    readonly locale: PlanLocale;
    /** Уровень ученика: перевод открытой задачи даётся только A1-A2. */
    readonly level: LessonLevel;
    readonly twist: string | null;
    /** Слабые паттерны возвращаются в проверку, пока ученик не соберёт их верно. */
    readonly weak_patterns: string[];
    /** Сколько верных проверок пройдено в S5: после двух ход уходит в итог. */
    readonly checks_done: number;
    /** Сколько раз встретился каждый паттерн ошибки: из него собирается топ частых ошибок итога (§ ТЗ-18). */
    readonly pattern_counts: Record<string, number>;
    /** Активная задача: пока она не закрыта, новое задание не выдаётся (§спец. 1). */
    readonly pendingTask: PendingTask | null;
    /** Фаза хода: чего ждёт сервер — ответа ученика или ответа на викторину. */
    readonly phase: TurnPhase;
    /** Сколько заданий прошло без выбора: выбор обязателен не реже каждого третьего (§спец. 8). */
    readonly tasks_since_choice: number;
    /**
     * Модерация прошлого хода: редирект запретной темы и просьба сменить задание. Живёт один ход, поэтому
     * промпт получает директиву и на следующем ходу — сигнал модели приходит после сборки её же промпта.
     */
    readonly moderation: LessonModeration;
    /**
     * Открывающее задание урока: null — оно не выдавалось. Сервер пишет его вместе с приветствием, а поле
     * фиксирует факт, поэтому незавершённый урок продолжается без повторного приветствия и нового opening.
     */
    readonly opening: string | null;
    /** Нормализованные предложения викторин, уже показанные в уроке: одно предложение не повторяется. */
    readonly used_quiz_sentences: string[];
    /**
     * Закрепление объявлено: на входе в S5 с остатком ходов цель объявляется один раз, дальше репетитор
     * молчит об этом. Защищает от повтора фразы «цель выполнена, закрепим».
     */
    readonly goal_announced: boolean;
    /** Урок закрыт: итоговый ход записан, новых ходов сервер не принимает. */
    readonly closed: boolean;
    /**
     * Цель урока по числу ходов: урок ведёт себя так, будто ходы кончились на этом номере, поэтому
     * достижение цели упирается в цель занятия, а не в остаток дня.
     */
    readonly target_turns: number;
    /**
     * Офер закрепления: цель достигнута, но ходы ещё есть — ученик либо закрепляет, либо принимает
     * продление сообщением. Закрытие наступает только когда ходы кончились.
     */
    readonly wrap_offer: boolean;
};

/** То, что видит клиент в блоке слов итогового хода: слово, значение и статус. */
export type LessonWordView = {
    readonly word: string;
    readonly meaning: string;
    readonly status: LessonWordStatus;
};

// ARCHITECT: диагностика хода (ТЗ-9): источник викторины и правок и причина каждого — их видно в логе без текста
// сообщений. Схемы состояния и переходы это не меняет: trace живёт только в ответе и в строке лога.
/** Источник викторины хода: из банка паттернов, из банка слова, от модели или без викторины. */
export type QuizSource = "pattern" | "bank" | "model" | "none";

/** Почему модельная викторина не годится: повтор, пример карточки, скрытое слово или чужое слово. */
export type QuizRejection = "repeat" | "example" | "hidden" | "unknown";

/** Причина викторины: повод, по которому источник именно такой (нет материала, отказ модели, паттерн). */
export type QuizReason =
    | "pattern"
    | "model"
    | "repeat"
    | "example"
    | "hidden"
    | "unknown"
    | "missing"
    | "empty"
    | "none";

/** Источник правок: из диффа исправленного предложения, из подсказок модели или без правок. */
export type CorrectionSource = "diff" | "hints" | "none";

/** Причина правок: почему карточек нет или откуда они взялись (guard — недоверенный correctedMessage). */
export type CorrectionReason =
    "diff" | "hints" | "guard_minimal" | "cyrillic" | "filtered" | "none";

/** Диагностика хода: этап, темп, источник и причина викторины и правок, слово, итог и офер. */
export interface TurnTrace {
    readonly stage: LessonStage;
    readonly pacing: PacingMode;
    readonly quizSource: QuizSource;
    readonly quizReason: QuizReason;
    readonly corrSource: CorrectionSource;
    readonly corrReason: CorrectionReason;
    readonly wordDue: boolean;
    readonly wrap: boolean;
    readonly offer: boolean;
    /** Повторная ошибка: модель признаёт факт одной строкой и идёт дальше без нового разбор. */
    readonly closeArgument: boolean;
    /** Остаток бюджета плана после хода: 0 — месячный бюджет исчерпан, урок закрыт. */
    readonly budgetLeft: number;
    /** Остаток ходов урока после хода: подпись шапки и диагностика совпадают. */
    readonly turnsLeft: number;
    /** ТЗ-2b: флаги санитизации прозы репетитора, только булевы для trace */
    readonly sanitizedProse?: boolean;
    readonly sanitizedSummary?: boolean;
    readonly sanitizedDictionary?: boolean;
    readonly sanitizedPersonality?: boolean;
}

// ARCHITECT: строка jsonb пишется нашим кодом, но читается как недоверенная: битая форма — null, и состояние
// собирается заново (§16.13). Границы совпадают с проверками схемы урока в БД.
const LessonWordSchema = z.strictObject({
    word: z.string().min(1).max(64),
    meaning: z.string().min(1).max(240),
    example: z.string().min(1).max(300),
    status: z.enum(LESSON_WORD_STATUSES),
    cardShown: z.boolean().optional(),
});

const RecentContextSchema = z.strictObject({
    text: z.string().max(2000),
    tokens: z.number().int().min(0).max(100_000),
});

const LessonRuleSchema = z.strictObject({
    correct_total: z.number().int().min(0).max(999),
    correct_streak: z.number().int().min(0).max(999),
    mastered: z.boolean(),
    // ARCHITECT: паттерн открытой ошибки появился вместе с ТЗ-30 и потому с дефолтом: старая строка читается как
    // «паттерн неизвестен», поэтому прогресс урока не теряется, а спор по повтору просто не закрывается.
    open_error: z
        .strictObject({
            type: z.enum(LESSON_ERROR_TYPES),
            count: z.number().int().min(0).max(99),
            pattern: z.string().min(1).max(240).nullable().default(null),
        })
        .nullable(),
});

const LessonStateSchema = z.strictObject({
    version: z.literal(2),
    // ARCHITECT: ревизия появилась вместе с конфликт-безопасной записью и потому с дефолтом: строка, записанная
    // до неё, читается как rev 0, поэтому прогресс урока не теряется (§ ТЗ-30).
    rev: z.number().int().min(0).max(1_000_000).default(0),
    stage: z.enum(LESSON_STAGES),
    turn_index: z.number().int().min(0).max(200),
    turns_left: z.number().int().min(0).max(999),
    pacing_mode: z.enum(PACING_MODES),
    rule: LessonRuleSchema,
    words: z.array(LessonWordSchema).min(1).max(LESSON_WORD_COUNT),
    next_word_due: z.number().int().min(0).max(200),
    next_activity_type: z.enum(ACTIVITY_TYPES),
    last_activity_types: z.array(z.enum(ACTIVITY_TYPES)).max(RECENT_CONTEXT_LIMIT),
    recent_contexts: z.array(RecentContextSchema).max(RECENT_CONTEXT_LIMIT),
    seed: z.string().min(1).max(64),
    // ARCHITECT: режим, локаль и уровень появились вместе с серверными открытыми задачами (§ ТЗ-9) и потому с
    // дефолтами: состояние, записанное до них, читается как «общий английский, ru, B1» — прогресс не теряется.
    mode: z.enum(LESSON_MODES).default("general"),
    locale: z.enum(["ru", "en", "es"]).default("ru"),
    level: z.enum(LESSON_LEVELS).default("B1"),
    twist: z.string().min(1).max(200).nullable(),
    weak_patterns: z.array(z.string().min(1).max(120)).max(WEAK_PATTERN_LIMIT),
    checks_done: z.number().int().min(0).max(9),
    // ARCHITECT: счётчик паттернов появился вместе со сводкой урока (§ ТЗ-18) и потому с дефолтом: старое
    // состояние читается как «ошибок не копилось» — прогресс урока не теряется.
    pattern_counts: z
        .record(z.string().min(1).max(120), z.number().int().min(0).max(99))
        .default({}),
    // ARCHITECT: поля машины хода появились позже остальных и потому с дефолтами: состояние, записанное до неё,
    // читается как «задачи нет» и не теряет прогресс урока.
    pendingTask: PendingTaskSchema.nullable().default(null),
    phase: z.enum(TURN_PHASES).default("awaiting_user"),
    tasks_since_choice: z.number().int().min(0).max(99).default(0),
    // ARCHITECT: флаги модерации появились вместе с ТЗ-7 и потому с дефолтом: состояние, записанное до неё,
    // читается как «модерации не было», поэтому прогресс урока не теряется.
    moderation: z
        .strictObject({ redirect: z.boolean(), changeTask: z.boolean() })
        .default({ redirect: false, changeTask: false }),
    // ARCHITECT: поля открывающего задания и использованных предложений викторин появились позже остальных
    // и потому с дефолтами: старое состояние читается как «opening не выдавался, повторов не было».
    opening: z.string().min(1).max(600).nullable().default(null),
    used_quiz_sentences: z.array(z.string().min(1).max(300)).max(USED_QUIZ_LIMIT).default([]),
    // ARCHITECT: поля консолидации и терминального состояния тоже с дефолтами: старое состояние читается как
    // «закрепление не объявлено, урок открыт», поэтому прогресс и незавершённый урок не теряются.
    goal_announced: z.boolean().default(false),
    closed: z.boolean().default(false),
    // ARCHITECT: цель урока и офер закрепления появились вместе с жизненным циклом урока и потому с дефолтами:
    // строка, записанная до них, читается как «цель 14 ходов, офера нет» — прогресс урока не теряется.
    target_turns: z
        .number()
        .int()
        .min(MIN_LESSON_TURNS)
        .max(MAX_LESSON_TURNS)
        .default(DEFAULT_LESSON_TURNS),
    wrap_offer: z.boolean().default(false),
});

/** Состояние из jsonb: null — строка пуста, бита или записана другой версией движка. */
export function readLessonState(value: unknown): LessonState | null {
    const parsed = LessonStateSchema.safeParse(value);

    return parsed.success ? parsed.data : null;
}

// ARCHITECT: колонка фильтра обновления — одна на обе формы условия: ревизия лежит в jsonb документа урока.
export const LESSON_REV_COLUMN = "plan->state->>rev";

/**
 * Условие обновления состояния по ревизии (§ ТЗ-30, § ТЗ-31): при rev 0 фильтр терпит и legacy-строку без rev
 * (null), и явный 0 — поэтому первый ход после деплоя не теряет старый урок; дальше запись идёт по точной rev,
 * и параллельный писатель получает пустое обновление. legacy=true — путь обновления обязан использовать .or().
 */
export function stateRevFilter(rev: number): { readonly legacy: boolean; readonly value: string } {
    return rev <= 0
        ? { legacy: true, value: `${LESSON_REV_COLUMN}.is.null,${LESSON_REV_COLUMN}.eq.0` }
        : { legacy: false, value: String(rev) };
}

/** Документ урока: план карточки цели и состояние хода. */
export interface LessonDocument {
    readonly plan: LessonPlan;
    readonly state: LessonState | null;
}

const DocumentSchema = z.strictObject({
    plan: z.unknown(),
    state: z.unknown().optional(),
    practiceV2: z.unknown().optional(),
    practiceLease: z.string().optional(),
});

/**
 * Разбор jsonb урока: сначала форма документа, затем старая плоская форма плана. null — строка чужая или
 * битая: вызывающий собирает план и состояние заново.
 */
export function readLessonDocument(value: unknown): LessonDocument | null {
    const document = DocumentSchema.safeParse(value);

    if (document.success) {
        const plan = readLessonPlan(document.data.plan);

        return plan === null ? null : { plan, state: readLessonState(document.data.state) };
    }

    const plan = readLessonPlan(value);

    return plan === null ? null : { plan, state: null };
}

/** Приведение значения к границам: цель урока не выходит за пределы [min, max]. */
function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

export interface LessonStateInput {
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
    /** План урока: из него берётся список целевых слов, отдельного списка у движка нет. */
    readonly plan: LessonPlan;
    readonly turnsLeft: number;
    /** Цель урока по числу ходов; не задана — берётся цель по умолчанию в границах урока. */
    readonly targetTurns?: number;
    /** Сцены последних пяти уроков: их не выбираем заново. */
    readonly excludeSeeds?: readonly string[];
    /** Сколько уроков пользователь прошёл до этого: сдвигает сцену и твист. */
    readonly lessonIndex?: number;
}

/** Индекс урока для выбора сцены: сочетание уровня и режима плюс номер занятия. */
export function seedIndex(level: LessonLevel, mode: LessonMode, lessonIndex: number): number {
    return (
        LESSON_LEVELS.indexOf(level) * LESSON_MODES.length +
        LESSON_MODES.indexOf(mode) +
        lessonIndex
    );
}

/** Начальное состояние урока: слова скрыты, этап нулевой, сцена и твист выбраны сервером. */
export function buildLessonState(input: LessonStateInput): LessonState {
    const index = seedIndex(input.level, input.mode, input.lessonIndex ?? 0);
    const scene = pickSeed(index, input.excludeSeeds ?? []);
    const words: LessonWord[] = input.plan.targetWords.slice(0, LESSON_WORD_COUNT).map((word) => ({
        word,
        meaning: wordMeaning(word, input.locale),
        example: wordExample(word),
        status: "hidden" as const,
    }));

    return {
        version: 2,
        rev: 0,
        stage: "S0",
        turn_index: 0,
        turns_left: input.turnsLeft,
        pacing_mode: pacingFor(input.turnsLeft, words.length, false),
        rule: { correct_total: 0, correct_streak: 0, mastered: false, open_error: null },
        words,
        next_word_due: wordTarget(1),
        next_activity_type: "choice",
        last_activity_types: [],
        recent_contexts: [],
        seed: scene.id,
        mode: input.mode,
        locale: input.locale,
        level: input.level,
        twist: null,
        // ARCHITECT: стартовые слабые паттерны приходят из дорожной карты: урок возвращает их в проверку с
        // самого начала, а дальше список растёт как раньше (§ канон ТЗ-10). Число и длина ключей обрезаются до
        // схемных: иначе строка состояния читалась бы как битая и урок сбрасывался бы.
        weak_patterns: input.plan.weakPatterns
            .slice(0, WEAK_PATTERN_LIMIT)
            .map((item) => item.slice(0, PATTERN_KEY_MAX)),
        checks_done: 0,
        pattern_counts: {},
        pendingTask: null,
        phase: "awaiting_user",
        tasks_since_choice: 0,
        moderation: { redirect: false, changeTask: false },
        opening: null,
        used_quiz_sentences: [],
        goal_announced: false,
        closed: false,
        target_turns: clamp(
            input.targetTurns ?? DEFAULT_LESSON_TURNS,
            MIN_LESSON_TURNS,
            MAX_LESSON_TURNS
        ),
        wrap_offer: false,
    };
}

/** Тип следующей викторины: выбор возвращается не реже каждого третьего задания (§спец. 8). */
export function nextQuizType(state: LessonState, errorType: LessonErrorType | null): ActivityType {
    if (state.tasks_since_choice >= CHOICE_EVERY_TASKS - 1) return "choice";

    const rotated = nextActivityType(
        errorType,
        state.rule.correct_streak,
        state.last_activity_types
    );

    // ARCHITECT: «своё предложение» проверкой не является, поэтому викторина берёт тип из ротации.
    return rotated === "sentence" ? rotationAfter(state.last_activity_types) : rotated;
}

/** Активная задача хода: вместе с ней переключается фаза, а счётчик выбора обнуляется на choice. */
export function withPendingTask(state: LessonState, task: PendingTask): LessonState {
    return {
        ...state,
        pendingTask: task,
        phase: task.kind === "quiz" ? "awaiting_quiz" : "awaiting_user",
        tasks_since_choice:
            task.quizType === "choice" ? 0 : Math.min(state.tasks_since_choice + 1, 99),
    };
}

/** Задача закрыта: следующее задание выдаст очередной ход, а не она сама. */
export function closeTask(state: LessonState): LessonState {
    return { ...state, pendingTask: null, phase: "awaiting_user" };
}

/**
 * Попытка оценённого промаха: двигается только счётчик попыток задачи. Фаза, очередь и план хода не
 * меняются — свободный текст попытку не сжигает, а упрощённый повтор остаётся той же задачей (§ ТЗ-29).
 */
export function bumpTaskAttempts(state: LessonState, attempts: number): LessonState {
    if (state.pendingTask === null) return state;

    return { ...state, pendingTask: { ...state.pendingTask, attempts } };
}

/**
 * Ответ на викторину через /quiz-answer двигает урок сам: правило считает верный ответ, слово вопроса
 * становится узнанным, а в S5 растёт счётчик проверок. Номер хода и остаток не меняются — их двигает только
 * ход, а не ответ на уже выданную карточку (§ ТЗ-29).
 */
export function recordQuizOutcome(state: LessonState, quiz: Quiz, correct: boolean): LessonState {
    const rule = nextRule(state.rule, {
        message: quizSentenceOf(quiz),
        previousMessage: null,
        hasError: false,
        errorType: null,
        quizCorrect: correct,
        introducedWord: null,
        recognizedWord: null,
        producedWord: null,
        pattern: null,
        quizSentence: null,
        tokens: 0,
        turnsLeft: state.turns_left,
    });
    const words = withWordStatus(
        state.words,
        correct ? quizWordIn(state.words, quiz) : null,
        "recognized"
    );
    const checks_done =
        state.stage === "S5" && correct
            ? Math.min(state.checks_done + 1, CHECKS_IN_REVIEW)
            : state.checks_done;

    return { ...state, rule, words, checks_done };
}

/**
 * Режим темпа по остатку ходов: A — остаток, R — ещё не введённые слова плюс два хода на правило.
 * NORMAL при A >= R+4, TIGHT при R+1..R+3, FINAL при 1..R, LAST при A = 0.
 */
export function pacingFor(
    turnsLeft: number,
    wordsNotIntroduced: number,
    mastered: boolean
): PacingMode {
    if (turnsLeft <= 0) return "LAST";

    const reserve = Math.max(0, wordsNotIntroduced) + (mastered ? 0 : 2);

    if (turnsLeft >= reserve + 4) return "NORMAL";
    if (turnsLeft >= reserve + 1) return "TIGHT";

    return "FINAL";
}

/** Естественный ход слова k (нумерация с единицы): 2k-1, то есть раньше дедлайна. */
export function wordTarget(k: number): number {
    return 2 * k - 1;
}

/** Крайний ход для слова k: не позже 2k, а пятое слово — не позже девятого хода. */
export function wordDeadline(k: number): number {
    return k >= LESSON_WORD_COUNT ? 9 : 2 * k;
}

/** Сколько слов урока ещё не показано карточкой. */
export function wordsNotIntroduced(state: LessonState): number {
    return state.words.filter((word) => word.status === "hidden").length;
}

/** Первое скрытое слово урока: его вводит карточка этого хода. */
export function nextHiddenWord(state: LessonState): LessonWord | null {
    return state.words.find((word) => word.status === "hidden") ?? null;
}

/** Оценка расхода на ход: среднее трёх последних ходов, умноженное на запас 1.2. */
export function tokensPerTurn(recent: readonly RecentContext[]): number {
    if (recent.length === 0) return TOKENS_PER_TURN_ESTIMATE;

    const sum = recent.reduce((total, entry) => total + entry.tokens, 0);

    return Math.max(1, Math.round((sum / recent.length) * TOKENS_ESTIMATE_FACTOR));
}

export interface TurnsLeftInput {
    /** Остаток сообщений дня: его вернул reserve_message, то есть текущий ход уже учтён. */
    readonly messagesRemaining: number;
    readonly tokensMonth: number;
    readonly recent: readonly RecentContext[];
    /** Цель урока: жёсткий предел ходов, который ведёт урок к достижению, а не к остатку дня. */
    readonly targetTurns: number;
    /** Номер текущего хода: цель отсчитывается от него, а не от остатка дня. */
    readonly turnIndex: number;
    /** Бюджет плана: столбец entitlements.monthly_token_budget; не задан — fallback-константа. */
    readonly monthlyBudget?: number;
}

/**
 * Остаток ходов урока: меньшее из цели урока и дневного лимита сообщений. Месячный бюджет токенов больше не
 * обрезает урок — он только жёстко останавливает занятие, когда бюджет плана исчерпан.
 */
export function turnsLeftFor(input: TurnsLeftInput): number {
    if ((input.monthlyBudget ?? MONTHLY_TOKEN_BUDGET) - input.tokensMonth <= 0) return 0;

    const byTarget = Math.max(0, input.targetTurns - input.turnIndex);
    const byMessages = Math.max(0, input.messagesRemaining);

    return Math.min(byTarget, byMessages);
}

/**
 * Остаток ходов урока для подписи: меньшее из цели урока и остатка сообщений дня. Исчерпанный бюджет плана
 * обнуляет счётчик: ходов без бюджета не бывает, и показывать их нельзя.
 */
export function lessonTurnsLeft(
    state: LessonState,
    dailyRemaining: number,
    budgetLeft: number = MONTHLY_TOKEN_BUDGET
): number {
    if (budgetLeft <= 0) return 0;

    return Math.min(
        Math.max(0, state.target_turns - state.turn_index),
        Math.max(0, dailyRemaining)
    );
}

/** Приведение предложения для сравнения: «верно по правилу» считается только в другом предложении. */
export function normalizeSentence(text: string): string {
    return text
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/[.!?,;:]+$/, "");
}

/** Директивы хода: то, что уходит модели блоком LESSON_STATE; решает их сервер, а не модель. */
export interface LessonDirectives {
    readonly stage: LessonStage;
    /** Номер разыгрываемого хода, нумерация с единицы. */
    readonly turnIndex: number;
    readonly turnsLeft: number;
    readonly pacing: PacingMode;
    readonly wordsNotIntroduced: number;
    /** Пора вводить слово урока: карточку отдаёт модель, иначе её собирает сервер. */
    readonly wordDue: boolean;
    readonly nextWord: LessonWord | null;
    /** Ход обязан нести проверяемую викторину. */
    readonly quizRequired: boolean;
    readonly activityType: ActivityType;
    /** Тип викторины для обязательной проверки: «своё предложение» проверкой не является. */
    readonly quizType: ActivityType;
    readonly frame: string;
    /** Перевод открытой задачи на язык объяснений: null — перевода нет (английская локаль или строки нет). */
    readonly frameTranslation: string | null;
    /** Уровень ученика: перевод открытой задачи даётся только A1-A2. */
    readonly level: LessonLevel;
    /** Короткий пример ответа под рамку хода: каждое задание сопровождается образцом. */
    readonly example: string;
    /** Ученик задал служебный вопрос: ход начинается с прямого ответа на него. */
    readonly metaAnswer: boolean;
    readonly seedSetting: string;
    readonly seedAllows: readonly ContextTag[];
    readonly twist: string | null;
    /** Предупреждение об остатке: только при входе в TIGHT и FINAL. */
    readonly warning: boolean;
    /** Итоговый ход: подводка строкой, блок слов и ни одного вопроса. */
    readonly wrap: boolean;
    /** S5 — закрепление: проверочные и собственные предложения без новых слов. */
    readonly review: boolean;
    /** Сколько верных проверок закрепления ещё осталось: после двух проверочных заданий S5 больше их не даёт. */
    readonly checksLeft: number;
    /** Ученик затронул запретную тему: одна нейтральная строка-редирект к уроку, без морали (§ канон). */
    readonly redirect: boolean;
    /** Ученик просит другое задание: тип активности уже сменён сервером, модель только подтверждает. */
    readonly changeTask: boolean;
    /** Та же ошибка повторяется: разбор уже был — признать факт строкой и сразу дать задачу. */
    readonly closeArgument: boolean;
    /** Закрепление объявляется в этом ходу ровно один раз: цель выполнена, дальше закрепляем. */
    readonly reviewAnnounce: boolean;
    readonly limits: { readonly first: number; readonly follow: number };
    readonly weakPatterns: readonly string[];
    /** Сколько слов допустимо ввести за этот ход. */
    readonly wordsPerTurn: number;
}

/** Проверяемая тройка викторин: «своё предложение» в проверку не входит, поэтому ротация идёт по ней. */
const QUIZ_ROTATION: readonly ActivityType[] = ["choice", "gap-fill", "word-order"];

/** Тип викторины по ротации: следующий после последнего, поэтому подряд ничего не повторяется. */
export function rotationAfter(types: readonly ActivityType[]): ActivityType {
    const previous = types[types.length - 1];
    const at = previous === undefined ? -1 : QUIZ_ROTATION.indexOf(previous);

    return QUIZ_ROTATION[(at + 1) % QUIZ_ROTATION.length] as ActivityType;
}

/** Тип активности следующего хода: своё предложение после трёх верных, иначе тип по виду ошибки. */
export function nextActivityType(
    errorType: LessonErrorType | null,
    correctStreak: number,
    last: readonly ActivityType[]
): ActivityType {
    if (correctStreak >= RULE_MASTERY_STREAK + 1) return "sentence";

    const mapped = errorType === null ? null : QUIZ_BY_ERROR[errorType];

    if (mapped === null) return rotationAfter(last);

    // ARCHITECT: один тип викторины не идёт три хода подряд: третий повтор заменяется ротацией.
    const previous = last[last.length - 1];
    const before = last[last.length - 2];

    if (previous === mapped && before === mapped) return rotationAfter(last);

    return mapped;
}

/** Викторина по виду ошибки: время — выбор, форма — пропуск, порядок — сборка, слово — выбор варианта. */
const QUIZ_BY_ERROR: Record<LessonErrorType, ActivityType> = {
    tense: "choice",
    form: "gap-fill",
    order: "word-order",
    // ARCHITECT: неверный выбор слова проверяется вариантами: пропуск и сборка здесь не проверяют лексику.
    lexis: "choice",
};

/** Директивы хода по состоянию и остатку: этап, темп, слово, викторина, рамка и лимиты длины. */
export function turnDirectives(
    state: LessonState,
    turnsLeft: number,
    moderation: LessonModeration = NO_MODERATION,
    rule = ""
): LessonDirectives {
    const turnIndex = state.turn_index + 1; // ARCHITECT: жёсткий потолок в 18 ходов задаёт LAST: темпа ниже уже не бывает.
    const pacing =
        turnIndex >= MAX_LESSON_TURNS
            ? "LAST"
            : pacingFor(turnsLeft, wordsNotIntroduced(state), state.rule.mastered);
    const nextWord = nextHiddenWord(state);
    const wrap =
        state.stage === "S6" ||
        turnsLeft <= 0 ||
        turnIndex >= state.target_turns ||
        turnIndex >= MAX_LESSON_TURNS;
    // ARCHITECT: на ходу с открытой ошибкой слово не вводится, кроме FINAL и последнего хода по расписанию:
    // расписание слов жёсткое (2k), поэтому дедлайн сильнее мягкого гейта.
    const deadline = nextWord === null ? 0 : wordDeadline(state.words.indexOf(nextWord) + 1);
    const errorGate = state.rule.open_error !== null && pacing !== "FINAL" && turnIndex < deadline;
    // ARCHITECT: слово вводится только после освоения предыдущего: карточка без употребления не закрепляет
    // лексику. В FINAL переносить уже некуда, поэтому гейт снимается (§ канон ТЗ-3).
    const nextIndex = nextWord === null ? -1 : state.words.indexOf(nextWord);
    const previousWord = nextIndex > 0 ? state.words[nextIndex - 1] : undefined;
    const previousReady =
        previousWord === undefined ||
        previousWord.status === "recognized" ||
        previousWord.status === "produced";
    // ARCHITECT: дедлайн ввода слова снимает гейт предыдущего: расписание слов жёсткое (2k), поэтому к своему
    // крайнему ходу слово вводится, даже если предыдущее ещё не узнано — как обещает комментарий над errorGate.
    const progressionGate = pacing === "FINAL" || previousReady || turnIndex >= deadline;
    const wordDue =
        !wrap &&
        nextWord !== null &&
        state.next_word_due <= turnIndex &&
        !errorGate &&
        progressionGate;
    // ARCHITECT: викторина обязательна с S2, а не только с практики: разминка уже несёт показанное слово.
    // S5 — закрепление: пока проверки не собраны, ход несёт проверочное задание по правилу (§ ТЗ-28).
    const quizStage =
        state.stage === "S2" ||
        state.stage === "S3" ||
        state.stage === "S4" ||
        state.stage === "S5";
    // ARCHITECT: викторина обязательна только когда есть материал: показанное слово (карточкой) или открытая
    // ошибка. Иначе ход несёт открытое задание, а скрытое слово ради квиза не вводится (§спец. 5, 6).
    const quizMaterial =
        state.rule.open_error !== null || state.words.some((word) => word.status !== "hidden");
    const checksLeft = Math.max(0, CHECKS_IN_REVIEW - state.checks_done);
    // ARCHITECT: в S5 проверочное задание даётся, пока не собраны две верные проверки; после них репетитор
    // молчит о проверках и ведёт к итогу. Остальные этапы сохраняют правило «не реже двух ходов из трёх».
    const quizRequired =
        !wrap &&
        quizStage &&
        quizMaterial &&
        (state.stage === "S5"
            ? checksLeft > 0
            : state.rule.open_error !== null || turnIndex % QUIZ_EVERY_TURNS !== 0);
    const scene = sceneById(state.seed);
    const position = seedPosition(state.seed);
    const activity = lessonActivity({
        rule,
        seed: scene.id,
        seedPosition: position,
        mode: state.mode,
        level: state.level,
        locale: state.locale,
        turnIndex,
        shownWords: state.words.filter(({ status }) => status !== "hidden").map(({ word }) => word),
        patterns: state.rule.mastered
            ? []
            : [state.rule.open_error?.pattern ?? "", ...state.weak_patterns],
    });
    // ARCHITECT: спор закрывает повтор того же паттерна: разбор правила уже был, дальше только факт и задача.
    // Без паттерна (старая строка или разные ошибки одного вида) спор не закрывается (§ ТЗ-30).
    const closeArgument =
        state.rule.open_error !== null &&
        state.rule.open_error.count >= 2 &&
        state.rule.open_error.pattern !== null;

    return {
        // ARCHITECT: S0 — служебный старт: первый ход урока всегда крючок S1, дальше этап берётся из состояния.
        stage: state.stage === "S0" ? "S1" : state.stage,
        turnIndex,
        turnsLeft,
        pacing,
        wordsNotIntroduced: wordsNotIntroduced(state),
        wordDue,
        nextWord: wordDue ? nextWord : null,
        quizRequired,
        activityType: state.next_activity_type,
        // ARCHITECT: «своё предложение» проверкой не является: обязательная викторина берёт тип из ротации, где
        // выбор возвращается не реже каждого третьего задания (§спец. 8).
        quizType: nextQuizType(state, state.rule.open_error?.type ?? null),
        frame: activity.frame,
        frameTranslation: activity.frameTranslation,
        level: state.level,
        example: activity.example,
        metaAnswer: moderation.meta === true,
        seedSetting: scene.setting,
        seedAllows: scene.allows,
        twist: state.twist ?? twistFor(position, turnIndex),
        // ARCHITECT: вход в режим отличается от прошлого хода: предупреждение звучит один раз, а не каждый ход.
        warning: (pacing === "TIGHT" || pacing === "FINAL") && pacing !== state.pacing_mode,
        wrap,
        review: state.stage === "S5" && !wrap,
        checksLeft,
        reviewAnnounce: state.stage === "S5" && !wrap && !state.goal_announced,
        redirect: moderation.redirect,
        changeTask: moderation.changeTask,
        closeArgument,
        limits: WORD_LIMITS[pacing],
        weakPatterns: state.weak_patterns,
        wordsPerTurn: pacing === "FINAL" ? FINAL_WORDS_PER_TURN : 1,
    };
}

/**
 * Текст открытой задачи хода: ситуация, инструкция и рамка. Перевод уходит
 * отдельным полем taskTranslation, поэтому задание и перевод не склеиваются в прозе (§ ТЗ-18).
 */
export function openTaskText(directives: LessonDirectives): string {
    return directives.frame;
}

/** Перевод открытой задачи на язык объяснений: только A1-A2 и не-английская локаль, иначе null (§ ТЗ-18). */
export function openTaskTranslation(
    directives: LessonDirectives,
    locale: PlanLocale
): string | null {
    if (locale === "en") return null;

    return directives.frameTranslation;
}

/** Ход глазами движка: то, что сервер посчитал по реплике ученика, ответу викторины и карточкам. */
export interface LessonTurnInput {
    readonly message: string;
    /** Предыдущая реплика ученика из истории: верным считается только другое предложение. */
    readonly previousMessage: string | null;
    readonly hasError: boolean;
    readonly errorType: LessonErrorType | null;
    /** Итог проверки ответа викторины сервером: null — ответа в запросе не было. */
    readonly quizCorrect: boolean | null;
    /** Слово, карточка которого показана в этом ходу: её показала модель или собрал сервер. */
    readonly introducedWord: string | null;
    /** Слово, узнанное учеником в викторине. */
    readonly recognizedWord: string | null;
    /** Слово, употреблённое учеником самостоятельно. */
    readonly producedWord: string | null;
    readonly unevaluated?: boolean;
    /** Текст правила: на третьей повторной ошибке он помечается слабым. */
    readonly pattern: string | null;
    /** Подпись показанной викторины (нормализованное предложение): оно больше не повторяется в уроке. */
    readonly quizSentence: string | null;
    /** Ученик просит другое задание: тип активности берётся из ротации, а не из вида ошибки. */
    readonly changeTask?: boolean;
    /** Ученик затронул запретную тему: следующему ходу достаётся нейтральный редирект (§ канон). */
    readonly redirect?: boolean;
    readonly tokens: number;
    readonly turnsLeft: number;
    /**
     * Остаток сообщений дня после этого хода: терминал закрывает урок только когда он действительно нулевой.
     * Не задан — решение по turnsLeft (старое поведение чистых тестов движка).
     */
    readonly dailyRemaining?: number;
    /** Остаток бюджета плана после этого хода: ноль тоже закрывает урок, остаток оставляет офер. */
    readonly budgetLeft?: number;
}

/**
 * Не-ответ: короткая реплика, кириллица или «ok» без значимой ошибки и без ответа викторины. Такой ход правило
 * не закрепляет и не роняет — метрики честные (§ канон ТЗ-27).
 */
function isNonAnswer(turn: LessonTurnInput): boolean {
    if (turn.hasError || turn.quizCorrect !== null) return false;

    const cyrillic = turn.message.match(/[а-яё]/gi)?.length ?? 0;
    const latin = turn.message.match(/[a-z]/gi)?.length ?? 0;

    if (cyrillic > latin) return true;

    const words = turn.message.split(/\s+/).filter((part) => /[\p{L}]/u.test(part)).length;

    return words < MIN_RULE_ANSWER_WORDS;
}

/** Метрики правила после хода: верные в разных предложениях, серия и открытая ошибка. */
function nextRule(previous: LessonRuleState, turn: LessonTurnInput): LessonRuleState {
    // ARCHITECT: не-ответ («ok», «не понял», кириллица) правило не закрепляет и не роняет: метрики не двигаются.
    if (turn.unevaluated || isNonAnswer(turn)) return previous;

    // ARCHITECT: верным считается ход без значимой ошибки, без провала викторины и в другом предложении:
    // повтор той же фразы правило не закрепляет. Счётчики держатся в границах схемы — состояние читаемо.
    const isNewSentence =
        turn.previousMessage === null ||
        normalizeSentence(turn.previousMessage) !== normalizeSentence(turn.message);
    const correct = !turn.hasError && turn.quizCorrect !== false && isNewSentence;
    const total = correct ? Math.min(999, previous.correct_total + 1) : previous.correct_total;
    const streak = correct ? Math.min(999, previous.correct_streak + 1) : 0;
    // ARCHITECT: повтор — тот же паттерн ошибки, а не просто тот же вид: спор закрывается только когда
    // повторяется именно он (§ ТЗ-30).
    const repeated =
        previous.open_error !== null &&
        turn.pattern !== null &&
        previous.open_error.pattern === turn.pattern;
    const openError =
        turn.hasError && turn.errorType !== null
            ? {
                  type: turn.errorType,
                  count: Math.min(99, repeated ? (previous.open_error?.count ?? 0) + 1 : 1),
                  pattern: turn.pattern,
              }
            : correct
              ? null
              : previous.open_error;

    return {
        correct_total: total,
        correct_streak: streak,
        mastered: total >= RULE_MASTERY_TOTAL && streak >= RULE_MASTERY_STREAK,
        open_error: openError,
    };
}

/** Статус слова двигается только вперёд: узнанное не возвращается в скрытые. */
function withWordStatus(
    words: readonly LessonWord[],
    term: string | null,
    status: LessonWordStatus
): LessonWord[] {
    if (term === null) return [...words];

    const target = normalizeSentence(term);

    return words.map((word) => {
        if (normalizeSentence(word.word) !== target) return word;
        if (LESSON_WORD_STATUSES.indexOf(status) <= LESSON_WORD_STATUSES.indexOf(word.status))
            return word;

        return { ...word, status, cardShown: status === "introduced" || wasIntroduced(word) };
    });
}

/** Подпись показанной викторины добавляется в список использованных (FIFO, не больше лимита). */
function withUsedQuizSentence(used: readonly string[], sentence: string | null): string[] {
    if (sentence === null) return [...used];

    const normalized = normalizeSentence(sentence);

    if (normalized === "" || used.includes(normalized)) return [...used];

    return [...used, normalized].slice(-USED_QUIZ_LIMIT);
}

/** Сколько раз встретился паттерн ошибки: из этих чисел собирается топ частых ошибок итоговой сводки (§ ТЗ-18). */
function withPatternCount(
    counts: Readonly<Record<string, number>>,
    pattern: string | null
): Record<string, number> {
    if (pattern === null) return { ...counts };

    const key = pattern.slice(0, PATTERN_KEY_MAX);
    const next = Math.min(99, (counts[key] ?? 0) + 1);

    return { ...counts, [key]: next };
}

/** Паттерн помечается слабым на третьей повторной ошибке и возвращается в проверку. */
function withWeakPattern(
    patterns: readonly string[],
    rule: LessonRuleState,
    pattern: string | null
): string[] {
    if (pattern === null) return [...patterns];
    if (rule.open_error === null || rule.open_error.count < WEAK_PATTERN_LIMIT)
        return [...patterns];

    const key = pattern.slice(0, PATTERN_KEY_MAX);

    if (patterns.includes(key)) return [...patterns];

    return [...patterns, key].slice(-WEAK_PATTERN_LIMIT);
}

interface StageInput {
    readonly previous: LessonStage;
    readonly turnIndex: number;
    readonly turnsLeft: number;
    readonly rule: LessonRuleState;
    readonly allIntroduced: boolean;
}

/** Этап следующего хода: переходы заданы спецификацией, а не моделью. */
function nextStage(input: StageInput): LessonStage {
    // ARCHITECT: последний ход (остаток 0) или потолок ходов отправляют урок в итог; S5 — закрепление, и он
    // держит урок до последних 1-2 ходов, а не завершает его по освоенному правилу (§3).
    if (input.turnsLeft <= 0 || input.turnIndex >= MAX_LESSON_TURNS) return "S6";
    if (input.previous === "S6") return "S6";
    if (input.rule.open_error !== null && input.rule.open_error.count >= WEAK_PATTERN_LIMIT)
        return "S4";
    if (input.previous === "S4") return "S3";
    // ARCHITECT: S5 — закрепление: два верных ответа больше не завершают урок; итог — на последних 1-2 ходах.
    if (input.previous === "S5") return input.turnsLeft <= 1 ? "S6" : "S5";
    // ARCHITECT: этап считается для предстоящего хода: после хода 1 идёт разминка S2, с хода 4 — практика.
    const upcoming = input.turnIndex + 1;

    if (upcoming <= HOOK_TURNS) return "S1";
    if (upcoming <= HOOK_TURNS + PRIME_TURNS) return "S2";
    if ((input.rule.mastered && input.allIntroduced) || input.turnsLeft <= 1) return "S5";

    return "S3";
}

/**
 * Ход урока: считает метрики правила, двигает статусы слов, выбирает этап, тип активности, расписание
 * следующего слова и сохраняет контекст хода. Возвращает состояние для сохранения в jsonb.
 */
export function applyTurn(state: LessonState, turn: LessonTurnInput): LessonState {
    const turnIndex = state.turn_index + 1;
    // ARCHITECT: последний ход по цели или по потолку закрывает урок с первого раза: остаток ходов обнуляется,
    // поэтому этап уходит в S6 при любом остатке дня и бюджета, а продление больше не нужно (§ канон ТЗ-27).
    const finalTurn = turnIndex >= state.target_turns || turnIndex >= MAX_LESSON_TURNS;
    const turnsLeft = finalTurn ? 0 : turn.turnsLeft;
    const rule = nextRule(state.rule, turn);
    const words = withWordStatus(
        withWordStatus(
            withWordStatus(state.words, turn.introducedWord, "introduced"),
            turn.recognizedWord,
            "recognized"
        ),
        turn.producedWord,
        "produced"
    );
    const firstHidden = words.findIndex((word) => word.status === "hidden");
    const allIntroduced = firstHidden < 0;
    const checksDone =
        state.stage === "S5" && turn.quizCorrect === true
            ? Math.min(state.checks_done + 1, CHECKS_IN_REVIEW)
            : state.checks_done;
    // ARCHITECT: просьба сменить задание — решение сервера: тип берётся из ротации, то есть не последний
    // использованный, а следующий. Этапы урока и расписание слов это не двигает (§ канон).
    const activity =
        turn.changeTask === true
            ? rotationAfter(state.last_activity_types)
            : nextActivityType(turn.errorType, rule.correct_streak, state.last_activity_types);
    const remaining = words.filter((word) => word.status === "hidden").length;
    // ARCHITECT: жёсткий потолок урока задаёт LAST независимо от остатка квоты: дальше только итог.
    const pacing =
        turnIndex >= MAX_LESSON_TURNS ? "LAST" : pacingFor(turnsLeft, remaining, rule.mastered);
    // ARCHITECT: этап считается до записи состояния: от него зависят объявление закрепления и признак closed.
    const stage = nextStage({
        previous: state.stage,
        turnIndex,
        turnsLeft,
        rule,
        allIntroduced,
    });

    return {
        ...state,
        stage,
        turn_index: turnIndex,
        turns_left: turnsLeft,
        pacing_mode: pacing,
        rule,
        words,
        next_word_due: allIntroduced ? MAX_LESSON_TURNS + 1 : wordTarget(firstHidden + 1),
        next_activity_type: activity,
        last_activity_types: [...state.last_activity_types, activity].slice(-RECENT_CONTEXT_LIMIT),
        recent_contexts: [
            ...state.recent_contexts,
            { text: turn.message.slice(0, 2000), tokens: Math.min(turn.tokens, 100_000) },
        ].slice(-RECENT_CONTEXT_LIMIT),
        twist: state.twist ?? twistFor(seedPosition(state.seed), turnIndex),
        weak_patterns: withWeakPattern(state.weak_patterns, rule, turn.pattern),
        checks_done: checksDone,
        pattern_counts: withPatternCount(state.pattern_counts, turn.pattern),
        used_quiz_sentences: withUsedQuizSentence(state.used_quiz_sentences, turn.quizSentence),
        // ARCHITECT: флаги модерации живут один ход: сигнал модели приходит после сборки её промпта, поэтому
        // директива достаётся следующему ходу, а не теряется (§ канон).
        moderation: { redirect: turn.redirect === true, changeTask: turn.changeTask === true },
        // ARCHITECT: закрепление объявляется один раз на входе в S5 с остатком ходов, а итоговый ход S6
        // закрывает урок навсегда — новых ходов сервер после этого не принимает.
        goal_announced:
            state.goal_announced || (stage === "S5" && state.stage !== "S5" && turnsLeft >= 2),
        // ARCHITECT: S6 — терминал: итоговый ход закрывает урок с первого раза, офера продления больше нет.
        closed: stage === "S6",
        wrap_offer: false,
    };
}

/** Карточка слова, собранная сервером: термин, значение и пример берутся из состояния урока. */
export function fallbackWordCard(word: LessonWord): VocabWord {
    return { term: word.word, translation: word.meaning, context: word.example };
}

/** Идентификаторы вариантов выбора: те же короткие строки, что ждёт схема карточек. */
const OPTION_IDS = ["a", "b", "c", "d"] as const;

/** Экранирование термина перед подстановкой в регулярное выражение. */
function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Предложение викторины с вырезанным словом: по этой форме ловится повтор примера карточки. */
function gapOf(sentence: string, word: string): string {
    return sentence.replace(new RegExp(`\\b${escapeRegExp(word)}\\b`, "i"), "___");
}

/**
 * Подпись предложения викторины для запрета повторов: у сборки — само предложение, у пропуска и выбора —
 * предложение с вырезанным словом (в этой же форме его хранит состояние).
 */
export function quizSentenceOf(quiz: Quiz): string {
    if (quiz.type === "word-order") return normalizeSentence(quiz.answer);

    return normalizeSentence(quiz.prompt.replace(/^[^:]*:\s*/, ""));
}

/** Подпись предложения под данный тип: форма та же, что у quizSentenceOf, поэтому повторы ловятся. */
function signatureFor(sentence: string, word: string, type: ActivityType): string {
    return type === "word-order"
        ? normalizeSentence(sentence)
        : normalizeSentence(gapOf(sentence, word));
}

/**
 * Предложение викторины из банка слова: не пример карточки и не показанное ранее в уроке. null — банк пуст
 * или все его предложения исчерпаны: лучше без викторины, чем повтор или спойлер примера (§7).
 */
function pickQuizSentence(state: LessonState, word: LessonWord, type: ActivityType): string | null {
    const used = new Set(state.used_quiz_sentences);
    const example = signatureFor(word.example, word.word, type);
    const candidates = quizBank(word.word).filter((sentence) => {
        const signature = signatureFor(sentence, word.word, type);

        return signature !== example && !used.has(signature);
    });

    if (candidates.length === 0) return null;

    return candidates[state.turn_index % candidates.length] ?? candidates[0];
}

/**
 * Тип викторины по однозначности пропуска: gap-fill остаётся только когда пропущено служебное слово
 * (артикль, be-форма, вспомогательный глагол) — его восстанавливают по правилу. Знаменательное слово в
 * пропуске угадывается наугад, поэтому задание превращается в сборку предложения (§ ТЗ-22).
 */
export function gapFillTypeFor(word: string, type: ActivityType): ActivityType {
    if (type !== "gap-fill") return type;

    return GAP_FILL_FUNCTION_WORDS.has(word.toLowerCase()) ? "gap-fill" : "word-order";
}

/**
 * Викторина, собранная сервером: пропуск, выбор или сборка предложения из банка слова, а не из примера
 * карточки. Вопросы на английском, верный ответ входит в карточку, поэтому проверка остаётся серверной.
 */
export function fallbackQuiz(
    state: LessonState,
    word: LessonWord,
    type: ActivityType
): Quiz | null {
    // ARCHITECT: пропуск однозначен только для служебного слова: иначе сервер отдаёт сборку предложения.
    const effective = gapFillTypeFor(word.word, type);
    const sentence = pickQuizSentence(state, word, effective);

    if (sentence === null) return null;

    if (effective === "word-order") {
        const parts = sentence.split(/\s+/).slice(0, 12);

        if (parts.length < 2) return null;

        return {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: parts,
            answer: sentence,
        };
    }

    const gap = gapOf(sentence, word.word);

    if (effective === "choice") {
        // ARCHITECT: в дистракторы идут только показанные слова: скрытое слово в вариантах — спойлер, а без
        // дистракторов викторины лучше не задавать вовсе (§ ТЗ-29).
        const others = state.words
            .filter(
                (item) =>
                    item.status !== "hidden" &&
                    normalizeSentence(item.word) !== normalizeSentence(word.word)
            )
            .slice(0, OPTION_IDS.length - 1)
            .map((item) => item.word);

        if (others.length === 0) return null;

        // ARCHITECT: верный вариант встаёт не первым: его место задаёт номер хода, иначе выбор решается
        // нажатием первой кнопки, а не знанием слова.
        const at = state.turn_index % (others.length + 1);
        const texts = [...others];
        texts.splice(at, 0, word.word);

        return {
            type: "choice",
            prompt: `Choose the right option: ${gap}`,
            options: texts.map((text, index) => ({
                id: OPTION_IDS[index] ?? "d",
                text,
            })),
            answerId: OPTION_IDS[at] ?? "a",
        };
    }

    return { type: "gap-fill", prompt: `Fill in the gap: ${gap}`, answer: word.word };
}

/**
 * Модельная викторина безопасна, если она не спойлерит и не повторяется: слово квиза не hidden (введено
 * ранее или карточкой этого хода), предложение новое и не равно примеру карточки. Квиз, не задевающий целевые
 * слова, спойлерить нечего — принимается как есть, а тип модели не перетирается маппингом (§6).
 * null — карточка годится; иначе причина отказа, по ней роутер пишет trace.
 */
export function modelQuizRejection(
    state: LessonState,
    quiz: Quiz,
    currentWord: LessonWord | null
): QuizRejection | null {
    const signature = quizSentenceOf(quiz);

    if (state.used_quiz_sentences.includes(signature)) return "repeat";

    const term = quizWordIn(state.words, quiz);

    if (term === null) return null;

    const word =
        state.words.find((item) => normalizeSentence(item.word) === normalizeSentence(term)) ??
        null;
    const introducedThisTurn =
        currentWord !== null && normalizeSentence(currentWord.word) === normalizeSentence(term);

    if (word === null) return "unknown";
    if (word.status === "hidden" && !introducedThisTurn) return "hidden";

    const exampleFull = normalizeSentence(word.example);
    const exampleGap = normalizeSentence(gapOf(word.example, word.word));

    return signature !== exampleFull && signature !== exampleGap ? null : "example";
}

/**
 * Викторина хода с анти-спойлером: модельная карточка принимается, только если её слово уже показано
 * карточкой, предложение новое и не совпадает с примером. Иначе сервер собирает fallback по введённому слову,
 * а если введённых слов нет — викторина снимается вовсе (§6, §7).
 */
export function resolveLessonQuiz(
    state: LessonState,
    modelQuiz: Quiz | null,
    type: ActivityType,
    fallbackWord: LessonWord | null = null
): Quiz | null {
    if (modelQuiz !== null && modelQuizRejection(state, modelQuiz, fallbackWord) === null) {
        // ARCHITECT: модельный пропуск со знаменательным словом тоже неоднозначен: нормализуем его до сборки,
        // а без пропуска в задании — отклоняем и идём в серверный fallback (§ канон ТЗ-27).
        const normalized = normalizeQuizAmbiguity(modelQuiz);

        if (normalized !== null) return normalized;
    }

    // ARCHITECT: обязательная викторина не исчезает на ранних ходах: если введённых слов ещё нет, берём слово,
    // которое сервер вводит этим ходом (карточка показана выше), поэтому викторина строится из его банка.
    // Банк слова мог быть исчерпан показанными предложениями: тогда викторину собирает следующее введённое
    // слово, а не снимается вовсе — спойлера нет, все кандидаты уже показаны карточкой (§6, §7).
    const candidates = [
        ...state.words.filter((word) => word.status !== "hidden"),
        ...(fallbackWord === null ? [] : [fallbackWord]),
    ];

    for (const word of candidates) {
        const quiz = fallbackQuiz(state, word, type);

        if (quiz !== null) return quiz;
    }

    return null;
}

/** Факты хода для trace викторины: что показал ход и почему сервер собрал её сам. */
export interface QuizTraceInput {
    /** Викторина, которая ушла клиенту: null — ход без викторины. */
    readonly shown: Quiz | null;
    /** Викторина модели: она же источник, если ушла клиенту без замены. */
    readonly modelQuiz: Quiz | null;
    /** Викторина, собранная из банка паттернов ошибки. */
    readonly patternCard: Quiz | null;
    /** Слово, показанное карточкой этого хода: по нему строится серверная викторина. */
    readonly fallbackWord: LessonWord | null;
    /** Викторина была обязательна: без неё причина «нет материала». */
    readonly required: boolean;
}

/**
 * Источник и причина викторины хода для trace: банк паттернов, принятая карточка модели или серверный банк
 * слова (с причиной отказа модели). Логика отказа не дублируется — она в modelQuizRejection.
 */
export function quizTrace(
    state: LessonState,
    input: QuizTraceInput
): { readonly source: QuizSource; readonly reason: QuizReason } {
    if (input.patternCard !== null && input.shown === input.patternCard)
        return { source: "pattern", reason: "pattern" };
    if (input.shown === null) return { source: "none", reason: input.required ? "empty" : "none" };
    if (input.modelQuiz !== null && input.shown === input.modelQuiz)
        return { source: "model", reason: "model" };
    if (input.modelQuiz === null) return { source: "bank", reason: "missing" };

    return {
        source: "bank",
        reason: modelQuizRejection(state, input.modelQuiz, input.fallbackWord) ?? "missing",
    };
}

/** Факты хода для trace правок: сколько их и по какой ветке они собраны. */
export interface CorrectionTraceInput {
    /** Сколько правок ушло клиенту. */
    readonly count: number;
    /** Реплика кириллицей: правки не разбираются. */
    readonly cyrillic: boolean;
    /** Карточки модели пришли: отказ правок при них — отброс незначимого и выдуманного. */
    readonly hasCards: boolean;
    /** Причина разбора правок из buildCorrections (дифф/подсказки/guard); null — правки не разбирались. */
    readonly reason: CorrectionReason | null;
}

/** Источник и причина правок хода для trace: дифф, подсказки модели, guard или отсутствие. */
export function correctionTrace(input: CorrectionTraceInput): {
    readonly source: CorrectionSource;
    readonly reason: CorrectionReason;
} {
    if (input.cyrillic) return { source: "none", reason: "cyrillic" };
    if (!input.hasCards) return { source: "none", reason: "none" };
    if (input.reason === "guard_minimal") return { source: "hints", reason: "guard_minimal" };
    if (input.count === 0) return { source: "none", reason: "filtered" };

    return input.reason === "diff"
        ? { source: "diff", reason: "diff" }
        : { source: "hints", reason: "hints" };
}

/** Подпись викторины свежая: предложения не было в уроке и оно не равно примеру слова (спойлер). */
function isFreshQuiz(state: LessonState, quiz: Quiz): boolean {
    const signature = quizSentenceOf(quiz);

    if (state.used_quiz_sentences.includes(signature)) return false;

    return !state.words.some(
        (word) =>
            normalizeSentence(word.example) === signature ||
            normalizeSentence(gapOf(word.example, word.word)) === signature
    );
}

/**
 * Однозначность пропуска: gap-fill со знаменательным словом угадывается наугад, поэтому сервер превращает его в
 * сборку предложения, подставляя ответ в первый пропуск. Служебное слово (артикль, be-форма, вспомогательный
 * глагол) остаётся пропуском — его восстанавливают по правилу (§ канон ТЗ-27). null — пропуска в задании нет:
 * задание отклоняется, лучше без викторины, чем неоднозначная.
 */
export function normalizeQuizAmbiguity(quiz: Quiz): Quiz | null {
    if (quiz.type !== "gap-fill") return quiz;
    if (GAP_FILL_FUNCTION_WORDS.has(quiz.answer.toLowerCase())) return quiz;
    if (!quiz.prompt.includes("___")) return null;

    // ARCHITECT: подпись задания («Fill in the gap:») в сборку не входит — та же граница, что у quizSentenceOf.
    const sentence = quiz.prompt.replace(/^[^:]*:\s*/, "").replace("___", quiz.answer);
    const words = sentence.split(/\s+/).slice(0, 12);

    if (words.length < 2) return null;

    return {
        type: "word-order",
        prompt: "Put the words in the right order.",
        words,
        answer: sentence,
    };
}

/**
 * Викторина по паттерну ошибки: берётся только из серверного банка паттернов, а не из предложения модели. Задание
 * того же типа, что просит ход, пока есть; иначе — любое задание ключа. Пропуск со знаменательным словом до
 * проверки свежести превращается в сборку, поэтому неоднозначного пропуска из банка не бывает (§ ТЗ-10, ТЗ-27).
 * Возврат null — банк пуст или исчерпан: лучше без викторины, чем повтор.
 */
export function patternQuiz(state: LessonState, pattern: string, type: ActivityType): Quiz | null {
    const bank = patternBank(pattern);
    const preferred = bank.filter((task) => task.type === type);
    const rest = bank.filter((task) => task.type !== type);

    for (const task of [...preferred, ...rest]) {
        const quiz = normalizeQuizAmbiguity(task);

        if (quiz !== null && isFreshQuiz(state, quiz)) return quiz;
    }

    return null;
}

/**
 * Проверка ответа викторины сервером: сверка идёт с верным ответом сохранённой карточки, а не с тем, что
 * пришло от клиента (§16.2). null — проверять нечего: викторины не было.
 */
export function verifyQuizAnswer(quiz: Quiz | null, answer: string): boolean | null {
    if (quiz === null) return null;

    const given = normalizeSentence(answer);

    if (quiz.type === "choice") return given === normalizeSentence(quiz.answerId);

    return given === normalizeSentence(quiz.answer);
}

/** Блок слов итогового хода: слово, значение и статус — рисует клиент. */
export function toWordViews(state: LessonState): LessonWordView[] {
    return state.words.map(({ word, meaning, status }) => ({ word, meaning, status }));
}

/** Слова урока, употреблённые учеником сами: это и есть блок done.words итогового хода (§ ТЗ-18). */
export function wasIntroduced(word: LessonWord): boolean {
    // Older lessons only recorded status. A quiz can recognize a word without a vocabulary card.
    return word.cardShown ?? word.status !== "hidden";
}

export function producedWordViews(state: LessonState): LessonWordView[] {
    return state.words
        .filter((word) => wasIntroduced(word) && word.status === "produced")
        .map(({ word, meaning, status }) => ({ word, meaning, status }));
}

/**
 * Сводка урока: слова, счётчики и топ-3 частых ошибок — итоговая карточка без статусов (§ ТЗ-18).
 * ARCHITECT: в producedWords уходят ВСЕ введённые слова (ТЗ-23): итог отвечает на вопрос «что я прошёл», а
 * число употреблённых несёт счётчик produced. Для закрепления передаём названия наиболее частых ошибок на языке объяснений.
 */
export function wrapSummary(state: LessonState): StageWrapSummary {
    const topErrors = Object.entries(state.pattern_counts)
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .slice(0, 3)
        .map(([rule, count]) => ({ rule: patternLabel(rule, state.locale), count }));
    const introducedWords = state.words
        .filter(wasIntroduced)
        .map(({ word, meaning }) => ({ word, meaning }));

    return {
        topErrors,
        producedWords: introducedWords,
        introduced: introducedWords.length,
        produced: state.words.filter((word) => wasIntroduced(word) && word.status === "produced")
            .length,
        turns: state.turn_index,
    };
}

/** Упоминание слова как отдельного слова: подстрока внутри другого слова счётчику не считается. */
function mentionsWord(word: string, text: string): boolean {
    return new RegExp(`\\b${escapeRegExp(word)}\\b`, "i").test(text);
}

/** Слово урока, употреблённое учеником в реплике: по нему ставится статус produced. */
export function producedWordIn(words: readonly LessonWord[], message: string): string | null {
    return (
        words.find((word) => wasIntroduced(word) && mentionsWord(word.word, message))?.word ?? null
    );
}

/** Слово встречается в тексте как отдельное слово: подстрока внутри другого слова не считается. */
export function wordInText(word: string, text: string): boolean {
    return mentionsWord(word, text);
}

/** Слово урока, о котором спрашивает викторина: по верному ответу оно становится узнанным. */
export function quizWordIn(words: readonly LessonWord[], quiz: Quiz | null): string | null {
    if (quiz === null) return null;

    if (quiz.type === "choice") {
        // ARCHITECT: слово ищется по тексту верного варианта, а не по подстроке JSON: иначе узнанным
        // становилось слово из подписи задания или чужого варианта (§ ТЗ-29).
        const candidate = quiz.options.find((option) => option.id === quiz.answerId)?.text ?? null;

        if (candidate === null) return null;

        return (
            words.find((word) => normalizeSentence(word.word) === normalizeSentence(candidate))
                ?.word ?? null
        );
    }

    // ARCHITECT: у пропуска и сборки слово ответа ищется как отдельное слово в верном ответе (§ ТЗ-29).
    return words.find((word) => wordInText(word.word, quiz.answer))?.word ?? null;
}
/** Контекст хода для сборки сцены: цель и правило урока, реплика ученика и признаки текущего хода. */
export interface StageContext {
    readonly goal: string;
    readonly rule: string;
    readonly messagesLeft: number | null;
    readonly studentText: string;
    readonly corrections: readonly Correction[];
    readonly quiz: Quiz | null;
    readonly vocabWord: VocabWord | null;
    readonly pendingTask: PendingTask | null;
    readonly moderation: boolean;
    readonly wrapKind: "final" | "offer" | null;
    readonly revealed: boolean;
    readonly quizCorrect: boolean;
    readonly ruleMastered: boolean;
    readonly hintsUsed: boolean;
}

/** Событие хода репетитора по приоритету: первое совпадение сверху вниз побеждает. */
function stageTutorEvent(turnIndex: number, context: StageContext): StageTutorEvent {
    if (context.moderation) return "moderation";
    if (context.wrapKind !== null) return "wrap";
    if (turnIndex === 0) return "greeting";
    if (context.revealed) return "reveal";
    if (context.corrections.length > 0) return "correction";
    if (context.quizCorrect || context.ruleMastered) return "praise";
    if (context.pendingTask !== null) return "task";
    if (context.hintsUsed) return "hint";

    return "idle";
}

/** Ожидание ученика: пауза, итог и офер гасят задание, иначе режим задаёт активная викторина. */
function stageExpects(context: StageContext): StageExpects {
    if (context.moderation || context.wrapKind !== null) return "none";

    const task = context.pendingTask;

    if (task !== null && task.kind === "quiz") {
        if (task.quizType === "choice") return "choice";
        if (task.quizType === "gap-fill") return "gap";
        if (task.quizType === "word-order") return "order";
    }

    return "text";
}

/** Карточка викторины: варианты всегда, верный ответ — только после раскрытия (§16.6). */
function stageQuizCard(quiz: Quiz, revealed: boolean): StageQuizCard {
    if (quiz.type === "choice") {
        const options = quiz.options.map((option) => ({ id: option.id, text: option.text }));

        return revealed
            ? {
                  kind: "quiz",
                  id: "quiz",
                  active: false,
                  quizType: "choice",
                  prompt: quiz.prompt,
                  options,
                  translation: quiz.translation ?? null,
                  answer: quiz.answerId,
              }
            : {
                  kind: "quiz",
                  id: "quiz",
                  active: false,
                  quizType: "choice",
                  prompt: quiz.prompt,
                  options,
                  translation: quiz.translation ?? null,
              };
    }

    return revealed
        ? {
              kind: "quiz",
              id: "quiz",
              active: false,
              quizType: quiz.type,
              prompt: quiz.prompt,
              translation: quiz.translation ?? null,
              answer: quiz.answer,
          }
        : {
              kind: "quiz",
              id: "quiz",
              active: false,
              quizType: quiz.type,
              prompt: quiz.prompt,
              translation: quiz.translation ?? null,
          };
}

/** Статус слова урока по термину: null — слова нет в плане или оно скрыто, тогда карточка не строится. */
function visibleWordStatus(state: LessonState, term: string): LessonWordStatus | null {
    const found = state.words.find((word) => word.word === term);

    if (found === undefined || found.status === "hidden") return null;

    return found.status;
}

/** Карточки сцены: исправления, задание, слово и итог — в этом порядке; активна первая нерешённая. */
function stageCards(state: LessonState, context: StageContext): StageCard[] {
    const cards: StageCard[] = [];

    context.corrections.forEach((correction, index) => {
        cards.push({
            kind: "correction",
            id: `c${index}`,
            active: false,
            fragment: correction.fragment,
            rule: correction.rule,
            examples: correction.examples,
        });
    });

    const task = context.pendingTask;

    if (task !== null && task.kind === "quiz" && context.quiz !== null)
        cards.push(stageQuizCard(context.quiz, context.revealed));

    const word = context.vocabWord;

    if (word !== null && visibleWordStatus(state, word.term) !== null)
        cards.push({
            kind: "word",
            id: "word",
            active: false,
            term: word.term,
            meaning: word.translation,
        });

    if (context.wrapKind === "final")
        cards.push({ kind: "wrap", id: "wrap", active: false, summary: wrapSummary(state) });

    // ARCHITECT: активна первая нерешённая — викторина, если она есть; иначе первая карточка. Остальные свёрнуты.
    const quizAt = cards.findIndex((card) => card.kind === "quiz");
    const activeAt = quizAt >= 0 ? quizAt : cards.length > 0 ? 0 : -1;

    return cards.map((card, index) => ({ ...card, active: index === activeAt }));
}

/**
 * Аннотация последней реплики: у правки с готовой парой start/end берутся её смещения (если они указывают на
 * сам фрагмент), иначе фрагмент ищется подстрокой. Спаны сортируются по позиции, поэтому порядок карточек
 * приоритета на них не влияет (§ ТЗ-30).
 */
function stageAnnotation(context: StageContext): StageAnnotation | null {
    if (context.corrections.length === 0) return null;

    const text = context.studentText;
    const spans: StageAnnotationSpan[] = [];

    context.corrections.forEach((correction, index) => {
        // ARCHITECT: готовые смещения принимаются только если пара валидна и срез совпадает с фрагментом: иначе
        // подчёркивание сдвинулось бы на чужой участок реплики (§ ТЗ-30).
        const given =
            correction.start !== undefined &&
            correction.end !== undefined &&
            0 <= correction.start &&
            correction.start < correction.end &&
            correction.end <= text.length &&
            text.slice(correction.start, correction.end) === correction.fragment
                ? { start: correction.start, end: correction.end }
                : null;
        const start = given === null ? text.indexOf(correction.fragment) : given.start;
        const end = given === null ? start + correction.fragment.length : given.end;

        if (start < 0 || end > text.length) return;

        spans.push({ fragment: correction.fragment, correctionId: `c${index}`, start, end });
    });

    spans.sort((left, right) => left.start - right.start);

    return { text, spans };
}

/** Сцена хода: событие, ожидание, прогресс, карточки и аннотация — чистая функция от состояния и контекста. */
export function buildStage(state: LessonState, context: StageContext): StageDto {
    return {
        tutorEvent: stageTutorEvent(state.turn_index, context),
        expects: stageExpects(context),
        progress: {
            goal: context.goal,
            rule: context.rule,
            completion: Math.min(
                1,
                Math.max(0, state.turn_index / Math.max(1, state.target_turns))
            ),
            wordsLearned: state.words.filter((word) => word.status === "produced").length,
            messagesLeft: context.messagesLeft,
        },
        cards: stageCards(state, context),
        annotation: stageAnnotation(context),
    };
}
