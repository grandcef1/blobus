// ARCHITECT: план урока собирается детерминированно, без модели: цель, правило, целевые слова и
// последовательность активностей зависят только от уровня и режима. Модель получает план как данные и не
// решает, что будет на уроке (§16.8), а целевые слова не покидают сервер: наружу уходит только счётчик
// DTO без самих слов — утечь им неоткуда (§16.6).
// ARCHITECT: план живёт в lessons.plan (jsonb, колонка и тип уже есть в схеме core_learning) и обновляется
// после каждого хода: шаг, использованные слова, серия верных ответов, признак завершения.
import { z } from "zod";

import type { LessonStage, LessonState } from "./lessonState.ts";

export type LessonLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export type LessonMode = "interview" | "speaking" | "grammar" | "general";

export type LessonActivityId =
    | "quick-choice"
    | "transform"
    | "describe-word"
    | "find-error"
    | "mini-story"
    | "role-play"
    | "opinion";

export type LevelBand = "basic" | "middle" | "advanced";

export type PlanLocale = "ru" | "en" | "es";

/** Фишка хода: не больше одной за ход (см. perkFor). */
export type LessonPerk = "reveal" | "streak" | "fact";

export const LESSON_LEVELS: readonly LessonLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const LESSON_MODES: readonly LessonMode[] = ["interview", "speaking", "grammar", "general"];

// ARCHITECT: тип-алиас, а не интерфейс: неявную индексную подпись получают только объектные типы, поэтому
// в jsonb-колонку lessons.plan план кладётся без приведения типов и без any (§5.3, §16.13).
/** План урока целиком: то, что лежит в lessons.plan. */
export type LessonPlan = {
    readonly version: 1;
    readonly mode: LessonMode;
    readonly level: LessonLevel;
    /** Цель урока: объявляется репетитором и показывается карточкой; локализована на старте урока. */
    readonly goal: string;
    /** Одно правило урока: локализовано на старте урока. */
    readonly rule: string;
    /** Целевые слова урока: скрыты от ученика, наружу не отдаются ни текстом, ни DTO. */
    targetWords: string[];
    /** Уже употреблённые учеником целевые слова: счётчик прогресса карточки. */
    usedWords: string[];
    activities: LessonActivityId[];
    /** Пройдено этапов, 0..activities.length. */
    readonly step: number;
    /** Серия ходов без значимых ошибок. */
    readonly streak: number;
    readonly completed: boolean;
    /**
     * Тема следующего урока из дорожной карты: показывается в итоговом блоке, пока урок идёт — наружу не
     * уходит. null — карты нет (старая запись), темы тоже нет.
     */
    readonly nextTopic: string | null;
    /**
     * Слабые паттерны, пришедшие из прошлых уроков: урок возвращает их в проверку с самого старта. Внутри
     * урока список растёт как раньше (state.weak_patterns).
     */
    readonly weakPatterns: string[];
};

const BAND_BY_LEVEL: Record<LessonLevel, LevelBand> = {
    A1: "basic",
    A2: "basic",
    B1: "middle",
    B2: "middle",
    C1: "advanced",
    C2: "advanced",
};

/** Задача урока по режиму: одна строка, которую объявляет репетитор. */
// ARCHITECT: цель — отглагольное существительное, а не инфинитив: полоса и приветствие читаются как тема
// урока («расширение лексики»), а не как приказ («расширять лексику»). Формулировки короткие, без точки.
const MODE_GOALS: Record<PlanLocale, Record<LessonMode, string>> = {
    ru: {
        interview: "ответ на вопросы собеседования",
        speaking: "свободная речь в диалоге",
        grammar: "применение правила в речи",
        general: "расширение повседневной лексики",
    },
    en: {
        interview: "answers to interview questions",
        speaking: "free speech in everyday dialogue",
        grammar: "application of the rule in speech",
        general: "everyday vocabulary growth",
    },
    es: {
        interview: "respuestas a preguntas de entrevista",
        speaking: "habla libre en el diálogo diario",
        grammar: "aplicación de la regla al hablar",
        general: "ampliación del vocabulario cotidiano",
    },
};

/** Как звучит цель на полосе уровня: длина ответа и связность. */
// ARCHITECT: полоса уровня дополняет цель тем же существительным строем: «цель + в связных фразах» остаётся
// одной фразой до 60 символов и не превращается во второе предложение с точкой.
const BAND_FOCUS: Record<PlanLocale, Record<LevelBand, string>> = {
    ru: {
        basic: "в простых фразах",
        middle: "в связных фразах",
        advanced: "в развёрнутой форме",
    },
    en: {
        basic: "in simple phrases",
        middle: "in connected phrases",
        advanced: "in extended form",
    },
    es: {
        basic: "en frases simples",
        middle: "en frases conectadas",
        advanced: "en forma extendida",
    },
};

/** Правило урока: одна тема на режим, чтобы за урок правило было одно. */
const MODE_RULES: Record<PlanLocale, Record<LessonMode, string>> = {
    ru: {
        interview: "структура ответа: ситуация, действие, результат",
        speaking: "Present Simple для привычек и рутины",
        grammar: "Present Simple и Present Continuous: разница",
        general: "фразы повседневного общения",
    },
    en: {
        interview: "answer structure: situation, action, result",
        speaking: "Present Simple for habits and routines",
        grammar: "Present Simple vs Present Continuous",
        general: "everyday conversation phrases",
    },
    es: {
        interview: "estructura de respuesta: situación, acción, resultado",
        speaking: "Present Simple para hábitos y rutina",
        grammar: "Present Simple frente a Present Continuous",
        general: "frases de conversación cotidiana",
    },
};

/** Целевые слова урока по полосе уровня: пять слов, ученику не показываются. */
// ARCHITECT: пул полосы — источник выбора для дорожной карты: урок берёт пять ещё не изученных слов, а без
// карты (первый урок, старая запись) — первые пять, поэтому прежний план не меняется (§ дорожная карта).
const BAND_WORD_POOL: Record<LevelBand, readonly string[]> = {
    basic: [
        "breakfast",
        "weekend",
        "neighbour",
        "tired",
        "shopping",
        "laundry",
        "grocery",
        "commute",
        "hobby",
        "chore",
    ],
    middle: [
        "deadline",
        "improve",
        "decision",
        "reliable",
        "opportunity",
        "insight",
        "budget",
        "concern",
        "approach",
        "handle",
    ],
    advanced: [
        "trade-off",
        "assumption",
        "leverage",
        "nuance",
        "constraint",
        "inference",
        "threshold",
        "caveat",
        "robustness",
        "ambiguity",
    ],
};

/** Пул слов полосы уровня: из него дорожная карта выбирает целевые слова урока. */
export function bandWordPool(level: LessonLevel): readonly string[] {
    return BAND_WORD_POOL[BAND_BY_LEVEL[level]];
}

/** Правило режима: первое правило круга дорожной карты. */
export function modeRule(locale: PlanLocale, mode: LessonMode): string {
    return MODE_RULES[locale][mode];
}

/** Сколько слов берёт один урок: пять слов — длина урока, а не размер пула полосы. */
export const LESSON_WORD_COUNT = 5;

/** Порядок активностей урока: ротация обходит этот круг, подряд ничего не повторяется. */
export const ACTIVITY_CYCLE: readonly LessonActivityId[] = [
    "quick-choice",
    "transform",
    "describe-word",
    "find-error",
    "mini-story",
    "role-play",
    "opinion",
];

/** Сколько активностей в уроке: план на один урок, а не на сессию целиком. */
export const ACTIVITIES_PER_LESSON = 6;
/** Серия верных ответов, с которой репетитор отмечает прогресс. */
export const STREAK_THRESHOLD = 3;
/** Раз в столько ходов уместен один короткий факт о языке. */
export const FACT_EVERY_STEPS = 3;

/** Инструкция активности для промпта: русский текст видит только модель, ученику он не уходит. */
export const ACTIVITY_LINES: Record<LessonActivityId, string> = {
    "quick-choice":
        "быстрый выбор: дай два-три варианта, ученик выбирает подходящий и объясняет выбор",
    transform:
        "трансформация предложения: попроси переделать свою фразу — время, вопрос, отрицание",
    "describe-word":
        "опиши слово без называния: ученик объясняет слово своими словами, не произнося его",
    "find-error": "найди ошибку: одно предложение с одной ошибкой, ученик исправляет и объясняет",
    "mini-story": "мини-история: ученик отвечает двумя-тремя предложениями по заданной ситуации",
    "role-play": "ролевая сцена: ты играешь вторую роль и ведёшь реплику за неё",
    opinion: "мнение с аргументом: ученик отвечает на вопрос и объясняет почему",
};

// ARCHITECT: строку читает тот же сервер, но доверять ей нельзя: jsonb мог быть испорчен или записан другой
// версией плана, поэтому план разбирается схемой с границами (§16.6, §16.13).
const LessonPlanSchema = z.strictObject({
    version: z.literal(1),
    mode: z.enum(LESSON_MODES),
    level: z.enum(LESSON_LEVELS),
    goal: z.string().min(1).max(300),
    rule: z.string().min(1).max(300),
    targetWords: z.array(z.string().min(1).max(64)).min(1).max(8),
    usedWords: z.array(z.string().min(1).max(64)).max(8),
    activities: z.array(z.enum(ACTIVITY_CYCLE)).min(1).max(8),
    step: z.number().int().min(0).max(8),
    streak: z.number().int().min(0).max(999),
    completed: z.boolean(),
    // ARCHITECT: тема следующего урока появилась вместе с дорожной картой и потому с дефолтом: план, записанный
    // до неё, читается как «темы нет», а прогресс урока не теряется.
    nextTopic: z.string().min(1).max(300).nullable().default(null),
    // ARCHITECT: стартовые слабые паттерны появились вместе с картой по освоенности и потому с дефолтом: план,
    // записанный до неё, читается как «паттернов нет», поэтому прогресс урока не теряется.
    weakPatterns: z.array(z.string().min(1).max(120)).max(3).default([]),
});

/** План из jsonb: null — строка пуста, бита или записана другой версией; вызывающий строит новый план. */
export function readLessonPlan(value: unknown): LessonPlan | null {
    const parsed = LessonPlanSchema.safeParse(value);

    return parsed.success ? parsed.data : null;
}

/** Часть дорожной карты ученика, которую берёт план урока: правило, слова, тема и слабые паттерны. */
export interface PlanRoadmap {
    readonly rule: string;
    readonly targetWords: readonly string[];
    readonly nextTopic: string;
    readonly weakPatterns: readonly string[];
}

export interface LessonPlanInput {
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
    /** Дорожная карта ученика: ведёт правило и слова урока дальше пройденного (§ дорожная карта). */
    readonly roadmap?: PlanRoadmap | null;
}

// ARCHITECT: вход в круг активностей зависит только от уровня и режима: у одинаковых уроков план один и тот
// же (детерминированность держит тест), а ACTIVITIES_PER_LESSON меньше длины круга — значит подряд одна
// активность не встанет.
function activitiesFor(level: LessonLevel, mode: LessonMode): LessonActivityId[] {
    const offset =
        (LESSON_LEVELS.indexOf(level) * 2 + LESSON_MODES.indexOf(mode)) % ACTIVITY_CYCLE.length;

    return Array.from(
        { length: ACTIVITIES_PER_LESSON },
        (_, index) => ACTIVITY_CYCLE[(offset + index) % ACTIVITY_CYCLE.length]
    );
}

/** Следующая тема: пункт карты, отличный от текущего правила; иначе следующий вариант режима. */
function nextTopicFor(
    rule: string,
    roadmapTopic: string | null,
    locale: PlanLocale,
    mode: LessonMode
): string {
    if (roadmapTopic !== null && roadmapTopic.trim() !== "" && roadmapTopic !== rule)
        return roadmapTopic;

    // ARCHITECT: исчерпанная карта не обещает то же правило: детерминированно берётся следующий вариант режима
    // по кругу LESSON_MODES; случайности нет, поэтому два одинаковых урока дают одну тему (§ ТЗ-5).
    const alternatives = LESSON_MODES.map((item) => MODE_RULES[locale][item]).filter(
        (topic) => topic !== rule
    );
    const start = Math.max(0, LESSON_MODES.indexOf(mode));

    return alternatives[start % alternatives.length] ?? MODE_GOALS[locale][mode];
}

/** План урока по уровню и режиму: то же сочетание всегда даёт тот же план. */
export function buildLessonPlan(input: LessonPlanInput): LessonPlan {
    const band = BAND_BY_LEVEL[input.level];
    // ARCHITECT: дорожная карта сильнее выбора по уровню: правило и слова берутся из пройденного, а без карты
    // план собирается по уровню и режиму — как до карты (§ дорожная карта).
    const roadmap = input.roadmap ?? null;
    const rule = roadmap?.rule ?? MODE_RULES[input.locale][input.mode];

    return {
        version: 1,
        mode: input.mode,
        level: input.level,
        goal: `${MODE_GOALS[input.locale][input.mode]} ${BAND_FOCUS[input.locale][band]}`,
        rule,
        targetWords: [
            ...(roadmap?.targetWords ?? BAND_WORD_POOL[band].slice(0, LESSON_WORD_COUNT)),
        ],
        usedWords: [],
        activities: activitiesFor(input.level, input.mode),
        step: 0,
        streak: 0,
        completed: false,
        nextTopic: nextTopicFor(rule, roadmap?.nextTopic ?? null, input.locale, input.mode),
        weakPatterns: [...(roadmap?.weakPatterns ?? [])],
    };
}

/** Активность текущего этапа: за пределами плана возвращается последняя. */
export function activityAt(plan: LessonPlan): LessonActivityId {
    return plan.activities[Math.min(plan.step, plan.activities.length - 1)];
}

/** Режим строки сессии в режим плана: неизвестное значение ведёт себя как общий английский. */
export function modeOf(value: string): LessonMode {
    return LESSON_MODES.find((mode) => mode === value) ?? "general";
}

// ARCHITECT: слово считается употреблённым только как отдельное слово: подстрока внутри другого слова не
// должна двигать счётчик прогресса.
function mentions(text: string, word: string): boolean {
    return new RegExp(`\\b${word}\\b`, "i").test(text);
}

export interface PlanTurnInput {
    readonly studentMessage: string;
    /** Есть ли в ходу значимая ошибка: считается по уже отфильтрованным правкам, а не по сырому ответу. */
    readonly hasError: boolean;
}

/** Ход урока: шаг вперёд, целевые слова из реплики ученика, серия верных ответов и признак завершения. */
export function advancePlan(plan: LessonPlan, turn: PlanTurnInput): LessonPlan {
    const used = new Set(plan.usedWords);

    for (const word of plan.targetWords) if (mentions(turn.studentMessage, word)) used.add(word);

    const step = Math.min(plan.step + 1, plan.activities.length);

    return {
        ...plan,
        // ARCHITECT: порядок целевых слов сохраняется: счётчик прогресса не зависит от того, в каком порядке
        // ученик употреблял слова.
        usedWords: plan.targetWords.filter((word) => used.has(word)),
        step,
        streak: turn.hasError ? 0 : plan.streak + 1,
        completed: step >= plan.activities.length,
    };
}

/** Фишка хода: не больше одной. Приоритет — раскрытие слова урока, затем серия, затем факт о языке. */
export function perkFor(plan: LessonPlan): LessonPerk | null {
    if (plan.step + 1 >= plan.activities.length) return "reveal";
    if (plan.streak >= STREAK_THRESHOLD) return "streak";
    if (plan.step > 0 && plan.step % FACT_EVERY_STEPS === 0) return "fact";

    return null;
}

/** Слово урока: первое ещё не употреблённое целевое слово — его раскрывают в конце урока. */
export function revealWord(plan: LessonPlan): string {
    return plan.targetWords.find((word) => !plan.usedWords.includes(word)) ?? plan.targetWords[0];
}

/** То, что уходит клиенту: цель, правило, счётчики и состояние урока — без целевых слов. */
export interface LessonPlanDto {
    readonly goal: string;
    readonly rule: string;
    readonly step: number;
    readonly total: number;
    readonly wordsDone: number;
    readonly wordsTotal: number;
    readonly completed: boolean;
    /** Урок закрыт: итоговый ход записан, новых ходов сервер не принимает. */
    readonly closed: boolean;
    /** Этап урока (S0..S6) из состояния движка, а не шаг плана C-10. */
    readonly stage: LessonStage;
    /** Тема следующего урока: уходит клиенту только в закрытом уроке, иначе null. */
    readonly nextTopic: string | null;
}

/**
 * DTO карточки цели: тип не содержит целевых слов, поэтому утечь им неоткуда по конструкции. Состояние урока
 * приходит вторым аргументом: старое состояние без полей читается как «урок открыт», а этап берётся из него.
 */
export function toLessonPlanDto(plan: LessonPlan, state: LessonState | null): LessonPlanDto {
    // ARCHITECT: счётчики слов — серверный источник карточки цели: пока состояние есть, числа берутся из статусов
    // движка, поэтому «показано N из M» совпадает с выданными карточками. План — fallback старой строки.
    const wordsDone =
        state === null
            ? plan.usedWords.length
            : state.words.filter((word) => word.status !== "hidden").length;

    return {
        goal: plan.goal,
        rule: plan.rule,
        step: Math.min(plan.step, plan.activities.length),
        total: plan.activities.length,
        wordsDone,
        wordsTotal: state === null ? plan.targetWords.length : state.words.length,
        completed: plan.completed,
        closed: state?.closed ?? false,
        stage: state?.stage ?? "S0",
        // ARCHITECT: тема следующего урока — часть итогового блока: пока урок идёт, наружу она не уходит,
        // поэтому подсказкой по следующему занятию не становится (§16.6).
        nextTopic: state?.closed === true ? plan.nextTopic : null,
    };
}
