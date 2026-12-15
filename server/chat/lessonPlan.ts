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

/** Полоса уровня: из неё берётся пул слов, цель урока и трек тем (§ каталог тем). */
export function bandOf(level: LessonLevel): LevelBand {
    return BAND_BY_LEVEL[level];
}

/** Уровни полосы по порядку: второй уровень полосы получает трек со сдвигом, поэтому A1 ≠ A2. */
export const LEVELS_BY_BAND: Record<LevelBand, readonly LessonLevel[]> = {
    basic: ["A1", "A2"],
    middle: ["B1", "B2"],
    advanced: ["C1", "C2"],
};

/** Задача урока по режиму: официальная формулировка, которую объявляет репетитор. */
// ARCHITECT: цель — отглагольное существительное, а не инфинитив: полоса и приветствие читаются как тема
// урока («развитие лексики»), а не как приказ («развивать лексику»). Вместе с BAND_FOCUS формулировка
// остаётся в пределах 60 символов и без точки (§ канон ТЗ-10).
const MODE_GOALS: Record<PlanLocale, Record<LessonMode, string>> = {
    ru: {
        interview: "Ответы на вопросы собеседования",
        speaking: "Развитие свободной речи в диалоге",
        grammar: "Применение правила в устной речи",
        general: "Развитие лексики повседневного общения",
    },
    en: {
        interview: "Answers to interview questions",
        speaking: "Development of free speech in dialogue",
        grammar: "Application of grammar rules in speech",
        general: "Development of everyday vocabulary",
    },
    es: {
        interview: "Respuestas a preguntas de entrevista",
        speaking: "Desarrollo del habla libre en diálogo",
        grammar: "Aplicación de las reglas al hablar",
        general: "Ampliación del vocabulario cotidiano",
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
    return BAND_WORD_POOL[bandOf(level)];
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

/** Следующая тема: пункт карты, отличный от текущего правила; иначе следующая тема трека. */
function nextTopicFor(rule: string, roadmapTopic: string | null, track: readonly string[]): string {
    if (roadmapTopic !== null && roadmapTopic.trim() !== "" && roadmapTopic !== rule)
        return roadmapTopic;

    // ARCHITECT: исчерпанный трек не обещает то же правило: следующая тема берётся по порядку трека, а после
    // его конца — снова с начала. Случайности нет, поэтому два одинаковых урока дают одну тему (§ ТЗ-5).
    const at = track.indexOf(rule);

    return track[(at + 1) % track.length] ?? rule;
}

/** План урока по уровню и режиму: то же сочетание всегда даёт тот же план. */
export function buildLessonPlan(input: LessonPlanInput): LessonPlan {
    const band = bandOf(input.level);
    // ARCHITECT: дорожная карта сильнее выбора по уровню: правило и слова берутся из пройденного, а без карты
    // план берёт первую тему трека полосы — официальное название из каталога тем (§ каталог тем).
    const roadmap = input.roadmap ?? null;
    const track = trackFor(input.locale, input.level, input.mode);
    const rule = roadmap?.rule ?? track[0];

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
        nextTopic: nextTopicFor(rule, roadmap?.nextTopic ?? null, track),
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
            : state.words.filter((word) => word.cardShown ?? word.status !== "hidden").length;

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

/**
 * Каталог тем: официальные названия по локали, режиму и полосе уровня — по 15 тем на трек. Пока трек не
 * исчерпан, урок берёт следующую неосвоенную тему, а не повторяет уже пройденную (§ канон ТЗ-24).
 */
export const TOPIC_CATALOG: Record<
    PlanLocale,
    Record<LessonMode, Record<LevelBand, readonly string[]>>
> = {
    ru: {
        interview: {
            basic: [
                "Рассказ о себе в трёх предложениях",
                "Описание текущей работы и обязанностей",
                "Ответ на вопрос о причинах смены работы",
                "Простые вопросы к работодателю на собеседовании",
                "Описание навыков с can и be able to",
                "Ответ о прошлом опыте в Past Simple",
                "Формулы вежливого приветствия на собеседовании",
                "Ответ на вопрос о слабых сторонах",
                "Описание образования и учебных курсов",
                "Вопросы о графике и условиях работы",
                "Ответ о зарплатных ожиданиях простыми фразами",
                "Просьба повторить или уточнить вопрос",
                "Рассказ о хобби и интересах вне работы",
                "Ответ на вопрос о готовности к переезду",
                "Завершение собеседования и благодарность",
            ],
            middle: [
                "Структура STAR для поведенческих вопросов",
                "Ответ на вопрос о конфликте в команде",
                "История успешного проекта в трёх шагах",
                "Ответ о причинах интереса к компании",
                "Описание провала и выводов из него",
                "Аргументация сильных сторон с примерами",
                "Ответ о приоритетах под давлением сроков",
                "Вопросы о команде и зоне ответственности",
                "Ответ на вопрос о мотивации и целях",
                "Описание опыта наставничества и обучения",
                "Ответ на гипотетическую рабочую ситуацию",
                "Переговоры о зарплате и условиях",
                "Объяснение перерыва в карьере",
                "Ответ на вопрос о готовности к переработкам",
                "Уточняющие вопросы о процессе найма",
            ],
            advanced: [
                "Ответ на вопрос о стратегическом видении роли",
                "Аргументация решения с trade-offs и метриками",
                "Ответ о лидерстве в кризисной ситуации",
                "Разбор кейса с неполными данными",
                "Ответ о влиянии на бизнес-результат",
                "Переговоры о компенсационном пакете и бонусах",
                "Ответ о ценностях и культуре компании",
                "Описание управленческого провала и его последствий",
                "Ответ на провокационный вопрос о прежнем работодателе",
                "Аргументация смены отрасли без прямого опыта",
                "Ответ о долгосрочных карьерных планах",
                "Формулировка вопросов топ-менеджменту",
                "Ответ о приоритизации портфеля проектов",
                "Обсуждение рисков и комплаенса в роли",
                "Завершение интервью с резюме ценности",
            ],
        },
        speaking: {
            basic: [
                "Present Simple для ежедневных привычек",
                "Past Simple для вчерашних событий",
                "Present Continuous для момента речи",
                "Конструкция there is и there are в описании места",
                "Порядок слов в простом повествовательном предложении",
                "Вопросы с do и does в повседневном диалоге",
                "Артикли a и the в названиях предметов",
                "Множественное число существительных в бытовых описаниях",
                "Притяжательные местоимения в рассказе о семье",
                "Предлоги места in, on, at в описании дома",
                "Числительные и время в распорядке дня",
                "Модальный глагол can для умений и просьб",
                "Like и would like в разговоре о предпочтениях",
                "Фразы приветствия и прощания в коротком диалоге",
                "Past Simple с неправильными глаголами в рассказе о выходных",
            ],
            middle: [
                "Present Simple и Present Continuous в рассказе о привычках",
                "Present Perfect для опыта и результата",
                "Сравнение Past Simple и Present Perfect в диалоге",
                "Условные предложения первого типа в планах",
                "Конструкция used to для прошлых привычек",
                "Модальные глаголы should и have to в совете",
                "Фразовые глаголы в повседневном разговоре",
                "Косвенная речь в пересказе чужой просьбы",
                "Конструкция be going to для намерений",
                "Степени сравнения прилагательных в описании выбора",
                "Present Continuous для будущих договорённостей",
                "Вопросы с how long и how often о привычках",
                "Связки firstly, then, finally в пересказе событий",
                "Выражение мнения с I think и I suppose",
                "Герундий и инфинитив после глаголов предпочтения",
            ],
            advanced: [
                "Риторические приёмы в публичных выступлениях",
                "Инверсия для эмфазы в устной речи",
                "Смешанные условные предложения в гипотезах",
                "Дискурсивные маркеры уточнения и поправки",
                "Сослагательное наклонение в формальных пожеланиях",
                "Конструкции с cleft sentences для выделения темы",
                "Идиоматические выражения в неформальной беседе",
                "Хеджирование и смягчение категоричных утверждений",
                "Модальные конструкции вероятности в прогнозах",
                "Пассивные конструкции в академическом обсуждении",
                "Связная аргументация с контраргументами в дебатах",
                "Интонация и ударение в смысловом выделении",
                "Перефразирование и уточнение мысли в дискуссии",
                "Эллипсис и замена в спонтанной устной речи",
                "Вежливые формы несогласия в экспертном обсуждении",
            ],
        },
        grammar: {
            basic: [
                "Present Simple и окончание -s в третьем лице",
                "Present Continuous и окончание -ing в действии",
                "Past Simple с правильными глаголами",
                "Вопросы и отрицания в Past Simple",
                "Артикли a, an, the в простом тексте",
                "Множественное число и исключения в существительных",
                "Притяжательные и объектные местоимения",
                "Предлоги времени in, on, at",
                "Модальный глагол can в отрицании и вопросе",
                "Порядок слов в вопросительном предложении",
                "Степени сравнения коротких прилагательных",
                "Have got в утверждении и вопросе",
                "There is и there are в отрицании",
                "Наречия частоты в Present Simple",
                "Исчисляемые и неисчисляемые существительные с some и any",
            ],
            middle: [
                "Present Perfect и маркеры just, already, yet",
                "Past Continuous и Past Simple в одном рассказе",
                "Первый и второй тип условных предложений",
                "Пассивный залог в Present Simple и Past Simple",
                "Косвенная речь и сдвиг времен",
                "Модальные глаголы долженствования must и have to",
                "Герундий и инфинитив в структуре предложения",
                "Относительные местоимения who, which, that",
                "Фразовые глаголы и порядок дополнения",
                "Present Perfect Continuous в описании процесса",
                "Сравнительные конструкции as as и not as as",
                "Артикли с уникальными и абстрактными понятиями",
                "Придаточные времени с when и while",
                "Конструкция used to и would для прошлого",
                "Союзы цели и причины в сложном предложении",
            ],
            advanced: [
                "Инверсия в условных предложениях",
                "Сослагательное наклонение после глаголов требования",
                "Эмфатическое выделение с it и what",
                "Пассивный залог с модальными глаголами",
                "Условные предложения третьего типа в гипотезах",
                "Отглагольные существительные и номинализация",
                "Инфинитивные конструкции цели и результата",
                "Причастия и причастные обороты в тексте",
                "Модальные глаголы прошедшего времени в оценке",
                "Инверсия после отрицательных наречий",
                "Конструкции с it is essential that в формальном тексте",
                "Эллипсис подлежащего в формальном тексте",
                "Конструкции с irrespective of и regardless of",
                "Артикль и генерическое значение в академическом письме",
                "Уступительные придаточные с however и whereas",
            ],
        },
        general: {
            basic: [
                "Приветствие и знакомство с новым человеком",
                "Заказ еды и напитков в кафе",
                "Покупки в магазине и вопрос о цене",
                "Описание погоды и планов на день",
                "Разговор о семье и близких",
                "Вопрос дороги и объяснение маршрута",
                "Встреча и договорённость о времени",
                "Вежливые просьбы и благодарности",
                "Small talk о выходных и планах",
                "Телефонный звонок и просьба к собеседнику",
                "Описание самочувствия у врача",
                "Бронирование столика или номера",
                "Разговор о работе и учёбе",
                "Извинения и реакция на опоздание",
                "Прощание и пожелания на будущее",
            ],
            middle: [
                "Обсуждение новостей и событий недели",
                "Выражение мнения о фильме или книге",
                "Разговор о планах на отпуск и бронировании",
                "Обсуждение бюджета и повседневных расходов",
                "Жалоба на услугу и поиск решения",
                "Разговор о здоровом образе жизни",
                "Обсуждение технологий и гаджетов",
                "Договорённость о встрече с коллегами",
                "Разговор о переезде и аренде жилья",
                "Обсуждение учёбы и повышения квалификации",
                "Вежливый отказ и альтернативное предложение",
                "Разговор о традициях и праздниках",
                "Обсуждение экологии и привычек потребления",
                "Рассказ о проблеме и просьба о совете",
                "Поддержание беседы вопросами и реакциями",
            ],
            advanced: [
                "Обсуждение социальных трендов и их причин",
                "Аргументированная дискуссия о политике компании",
                "Обсуждение этических дилемм в технологиях",
                "Переговоры о сотрудничестве и партнёрстве",
                "Анализ причин и последствий экономических изменений",
                "Обсуждение культурных различий в деловой среде",
                "Формулировка обратной связи коллеге",
                "Обсуждение долгосрочных планов и рисков",
                "Полемика о роли образования в обществе",
                "Обсуждение медиа и достоверности источников",
                "Представление проекта перед аудиторией",
                "Обсуждение устойчивого развития и ресурсов",
                "Модерация спора и подведение итогов",
                "Реакция на критику с аргументами",
                "Обсуждение личной продуктивности и баланса",
            ],
        },
    },
    en: {
        interview: {
            basic: [
                "Self-presentation in three sentences",
                "Description of your current job and duties",
                "Reasons for changing a job",
                "Simple questions to the employer in an interview",
                "Skills described with can and be able to",
                "Past experience described in Past Simple",
                "Polite greeting formulas at an interview",
                "Answer to the question about weaknesses",
                "Education and training courses in your answer",
                "Questions about the schedule and working conditions",
                "Salary expectations in simple phrases",
                "A request to repeat or clarify a question",
                "Hobbies and interests outside work",
                "Answer about readiness to relocate",
                "Interview closing and words of thanks",
            ],
            middle: [
                "STAR structure for behavioural questions",
                "Answer about a conflict inside a team",
                "Success story of a project in three steps",
                "Reasons for your interest in the company",
                "A failure described with lessons learned",
                "Strengths supported by concrete examples",
                "Priorities under deadline pressure",
                "Questions about the team and responsibility",
                "Motivation and career goals in your answer",
                "Mentoring and training experience",
                "Answer to a hypothetical work situation",
                "Negotiating salary and working conditions",
                "A career break explained honestly",
                "Readiness for overtime work",
                "Clarifying questions about the hiring process",
            ],
            advanced: [
                "Strategic vision of the role in your answer",
                "A decision argued with trade-offs and metrics",
                "Leadership in a crisis situation",
                "A case worked through incomplete data",
                "Impact on business results and key metrics",
                "Compensation package and bonus negotiation",
                "Company values and culture in your answer",
                "A management failure and its consequences",
                "A provocative question about a former employer",
                "Industry switch argued without direct experience",
                "Long-term career plans and ambitions",
                "Questions for senior management",
                "Prioritising a portfolio of projects",
                "Risk and compliance discussed for the role",
                "Interview closing with a value summary",
            ],
        },
        speaking: {
            basic: [
                "Present Simple for daily habits",
                "Past Simple for yesterday's events",
                "Present Continuous for the moment of speaking",
                "There is and there are in describing a place",
                "Word order in a simple statement",
                "Do and does questions in everyday dialogue",
                "Articles a and the with everyday objects",
                "Plural nouns in everyday descriptions",
                "Possessive pronouns in talking about family",
                "Prepositions of place in, on, at around the house",
                "Numbers and time in a daily routine",
                "Modal verb can for abilities and requests",
                "Like and would like in talking about preferences",
                "Greeting and farewell phrases in a short dialogue",
                "Past Simple with irregular verbs about the weekend",
            ],
            middle: [
                "Present Simple and Present Continuous in daily talk",
                "Present Perfect for experience and results",
                "Past Simple versus Present Perfect in conversation",
                "First conditional for plans and promises",
                "Used to for past habits and routines",
                "Modal verbs should and have to in advice",
                "Phrasal verbs in everyday conversation",
                "Reported speech when retelling a request",
                "Be going to for intentions and plans",
                "Comparative adjectives when comparing options",
                "Present Continuous for fixed future arrangements",
                "How long and how often questions about habits",
                "Linkers firstly, then, finally in retelling events",
                "Expressing opinion with I think and I suppose",
                "Gerund and infinitive after verbs of preference",
            ],
            advanced: [
                "Rhetorical devices in public speaking",
                "Inversion for emphasis in spoken English",
                "Mixed conditionals in hypothetical reasoning",
                "Discourse markers for clarifying and correcting",
                "Subjunctive mood in formal wishes",
                "Cleft sentences for highlighting the topic",
                "Idiomatic expressions in informal conversation",
                "Hedging and softening categorical statements",
                "Modal structures of probability in forecasts",
                "Passive structures in academic discussion",
                "Coherent argumentation with counterarguments in debates",
                "Intonation and stress in meaning emphasis",
                "Paraphrasing and clarifying ideas in discussion",
                "Ellipsis and substitution in spontaneous speech",
                "Polite disagreement in expert discussion",
            ],
        },
        grammar: {
            basic: [
                "Present Simple and the third person -s",
                "Present Continuous and the -ing form",
                "Past Simple with regular verbs",
                "Questions and negatives in Past Simple",
                "Articles a, an, the in a simple text",
                "Plural forms and irregular nouns",
                "Possessive and object pronouns",
                "Prepositions of time in, on, at",
                "Modal verb can in negatives and questions",
                "Word order in questions",
                "Comparative forms of short adjectives",
                "Have got in statements and questions",
                "There is and there are in negatives",
                "Adverbs of frequency in Present Simple",
                "Countable and uncountable nouns with some and any",
            ],
            middle: [
                "Present Perfect with just, already, yet",
                "Past Continuous and Past Simple in one story",
                "First and second conditionals",
                "Passive voice in Present Simple and Past Simple",
                "Reported speech and tense backshift",
                "Modal verbs of obligation must and have to",
                "Gerund and infinitive in sentence structure",
                "Relative pronouns who, which, that",
                "Phrasal verbs and object order",
                "Present Perfect Continuous for ongoing processes",
                "Comparative structures as as and not as as",
                "Articles with unique and abstract nouns",
                "Time clauses with when and while",
                "Used to and would for past routines",
                "Conjunctions of purpose and reason in complex sentences",
            ],
            advanced: [
                "Inversion in conditional sentences",
                "Subjunctive after verbs of demand",
                "Emphatic highlighting with it and what",
                "Passive voice with modal verbs",
                "Third conditional in hypothetical situations",
                "Verbal nouns and nominalisation",
                "Infinitive structures of purpose and result",
                "Participles and participial clauses in texts",
                "Past modals of deduction and evaluation",
                "Inversion after negative adverbials",
                "It is essential that structures in formal writing",
                "Subject ellipsis in formal written text",
                "Structures with irrespective of and regardless of",
                "Articles with generic meaning in academic writing",
                "Concessive clauses with however and whereas",
            ],
        },
        general: {
            basic: [
                "Greeting and meeting a new person",
                "Ordering food and drinks in a cafe",
                "Shopping in a store and asking the price",
                "Describing the weather and daily plans",
                "Talking about family and close people",
                "Asking directions and explaining the route",
                "Meeting someone and agreeing on a time",
                "Polite requests and expressions of thanks",
                "Small talk about the weekend and plans",
                "A phone call and a request to the other person",
                "Describing symptoms during a doctor's visit",
                "Booking a table or a hotel room",
                "Talking about work and studies",
                "Apologising and reacting to being late",
                "Saying goodbye and wishing well",
            ],
            middle: [
                "Discussing the news and events of the week",
                "Giving an opinion about a film or book",
                "Talking about holiday plans and bookings",
                "Discussing a budget and everyday expenses",
                "Complaining about a service and finding a solution",
                "Talking about a healthy lifestyle",
                "Discussing technology and everyday gadgets",
                "Arranging a meeting with colleagues",
                "Talking about moving house and renting",
                "Discussing studies and professional development",
                "Polite refusal and an alternative suggestion",
                "Talking about traditions and public holidays",
                "Discussing ecology and consumption habits",
                "Describing a problem and asking for advice",
                "Keeping a conversation going with questions",
            ],
            advanced: [
                "Discussing social trends and their causes",
                "A reasoned discussion about company policy",
                "Discussing ethical dilemmas in technology",
                "Negotiating cooperation and partnership terms",
                "Analysing causes and effects of economic change",
                "Discussing cultural differences in business settings",
                "Formulating constructive feedback for a colleague",
                "Discussing long-term plans and their risks",
                "Debating the role of education in society",
                "Discussing media and the credibility of sources",
                "Presenting a project to an audience",
                "Discussing sustainable development and resources",
                "Moderating a debate and summing up",
                "Responding to criticism with arguments",
                "Discussing personal productivity and work balance",
            ],
        },
    },
    es: {
        interview: {
            basic: [
                "Presentación personal en tres frases",
                "Descripción del trabajo actual y las tareas",
                "Motivos del cambio de trabajo en la respuesta",
                "Preguntas simples al empleador en la entrevista",
                "Habilidades descritas con can y be able to",
                "Experiencia pasada contada en Past Simple",
                "Fórmulas de saludo cortés en la entrevista",
                "Respuesta a la pregunta sobre debilidades",
                "Formación académica y cursos en la respuesta",
                "Preguntas sobre horario y condiciones de trabajo",
                "Expectativas salariales con frases sencillas",
                "Petición de repetir o aclarar una pregunta",
                "Aficiones e intereses fuera del trabajo",
                "Respuesta sobre la disposición a mudarse",
                "Cierre de la entrevista con agradecimiento",
            ],
            middle: [
                "Estructura STAR para preguntas conductuales",
                "Respuesta sobre un conflicto dentro del equipo",
                "Historia de un proyecto exitoso en tres pasos",
                "Motivos del interés por la empresa",
                "Un fracaso contado con lo aprendido",
                "Fortalezas respaldadas por ejemplos concretos",
                "Prioridades bajo presión de plazos",
                "Preguntas sobre el equipo y las responsabilidades",
                "Motivación y metas profesionales en la respuesta",
                "Experiencia en mentoría y formación de equipo",
                "Respuesta a una situación laboral hipotética",
                "Negociación de salario y condiciones",
                "Una pausa profesional explicada con honestidad",
                "Disposición a trabajar horas extra",
                "Preguntas de aclaración sobre el proceso de selección",
            ],
            advanced: [
                "Visión estratégica del puesto en la respuesta",
                "Una decisión argumentada con trade-offs y métricas",
                "Liderazgo durante una situación de crisis",
                "Un caso resuelto con datos incompletos",
                "Impacto en los resultados del negocio",
                "Negociación del paquete salarial y los bonos",
                "Valores y cultura de la empresa en la respuesta",
                "Un fracaso de gestión y sus consecuencias",
                "Pregunta provocadora sobre el empleador anterior",
                "Cambio de sector argumentado sin experiencia directa",
                "Planes de carrera a largo plazo y ambiciones",
                "Preguntas dirigidas a la alta dirección",
                "Priorización de una cartera de proyectos",
                "Riesgos y cumplimiento aplicados al puesto",
                "Cierre de la entrevista con un resumen de valor",
            ],
        },
        speaking: {
            basic: [
                "Present Simple para hábitos diarios",
                "Past Simple para eventos de ayer",
                "Present Continuous para el momento de hablar",
                "There is y there are en la descripción de un lugar",
                "Orden de palabras en una frase enunciativa simple",
                "Preguntas con do y does en el diálogo cotidiano",
                "Artículos a y the con objetos cotidianos",
                "Plural de sustantivos en descripciones cotidianas",
                "Pronombres posesivos en relatos sobre la familia",
                "Preposiciones de lugar in, on, at en la casa",
                "Números y horas en la rutina diaria",
                "Verbo modal can para habilidades y peticiones",
                "Like y would like al hablar de preferencias",
                "Frases de saludo y despedida en un diálogo corto",
                "Past Simple con verbos irregulares sobre el fin de semana",
            ],
            middle: [
                "Present Simple y Present Continuous en la conversación diaria",
                "Present Perfect para experiencia y resultados",
                "Past Simple frente a Present Perfect en la conversación",
                "Primera condicional para planes y promesas",
                "Used to para hábitos y rutinas pasadas",
                "Modales should y have to al dar consejos",
                "Verbos frasales en la conversación diaria",
                "Estilo indirecto al repetir una petición ajena",
                "Be going to para intenciones y planes",
                "Adjetivos comparativos al comparar opciones",
                "Present Continuous para citas futuras confirmadas",
                "Preguntas con how long y how often sobre hábitos",
                "Conectores firstly, then, finally al narrar eventos",
                "Opinión expresada con I think e I suppose",
                "Gerundio e infinitivo tras verbos de preferencia",
            ],
            advanced: [
                "Recursos retóricos en el discurso público",
                "Inversión para el énfasis en el habla",
                "Condicionales mixtas en razonamientos hipotéticos",
                "Marcadores discursivos para aclarar y corregir",
                "Subjuntivo en deseos de registro formal",
                "Oraciones escindidas para destacar el tema",
                "Expresiones idiomáticas en la conversación informal",
                "Atenuación de afirmaciones demasiado categóricas",
                "Estructuras modales de probabilidad en pronósticos",
                "Estructuras pasivas en el debate académico",
                "Argumentación coherente con contraargumentos en el debate",
                "Entonación y acento para destacar el sentido",
                "Paráfrasis y precisión de ideas en la discusión",
                "Elipsis y sustitución en el habla espontánea",
                "Desacuerdo cortés en el debate entre expertos",
            ],
        },
        grammar: {
            basic: [
                "Present Simple y la -s de tercera persona",
                "Present Continuous y la forma -ing",
                "Past Simple con verbos regulares",
                "Preguntas y negaciones en Past Simple",
                "Artículos a, an, the en un texto simple",
                "Plurales y sustantivos irregulares",
                "Pronombres posesivos y de objeto",
                "Preposiciones de tiempo in, on, at",
                "Verbo modal can en negación e interrogación",
                "Orden de palabras en las oraciones interrogativas",
                "Comparativos de adjetivos cortos",
                "Have got en afirmación e interrogación",
                "There is y there are en la negación",
                "Adverbios de frecuencia en Present Simple",
                "Sustantivos contables e incontables con some y any",
            ],
            middle: [
                "Present Perfect con just, already, yet",
                "Past Continuous y Past Simple en un mismo relato",
                "Primera y segunda condicional en el contraste",
                "Voz pasiva en Present Simple y Past Simple",
                "Estilo indirecto y cambio de tiempos verbales",
                "Modales de obligación must y have to",
                "Gerundio e infinitivo en la estructura oracional",
                "Pronombres relativos who, which, that",
                "Verbos frasales y orden del objeto",
                "Present Perfect Continuous para procesos en curso",
                "Estructuras comparativas as as y not as as",
                "Artículos con nombres únicos y abstractos",
                "Oraciones temporales con when y while",
                "Used to y would para rutinas del pasado",
                "Conjunciones de fin y causa en oraciones complejas",
            ],
            advanced: [
                "Inversión en las oraciones condicionales",
                "Subjuntivo tras verbos de exigencia",
                "Énfasis con estructuras de it y what",
                "Voz pasiva con verbos modales",
                "Tercera condicional en situaciones hipotéticas",
                "Sustantivos verbales y nominalización",
                "Estructuras de infinitivo de fin y resultado",
                "Participios y cláusulas participiales en el texto",
                "Modales en pasado para deducción y evaluación",
                "Inversión tras adverbios negativos",
                "Estructuras con it is essential that en registro formal",
                "Elipsis del sujeto en el texto formal",
                "Estructuras con irrespective of y regardless of",
                "Artículos con valor genérico en la escritura académica",
                "Oraciones concesivas con however y whereas",
            ],
        },
        general: {
            basic: [
                "Saludo y presentación ante una persona nueva",
                "Pedido de comida y bebida en un café",
                "Compras en la tienda y pregunta por el precio",
                "Descripción del tiempo y de los planes del día",
                "Conversación sobre la familia y los cercanos",
                "Pregunta por el camino y explicación de la ruta",
                "Una cita acordada con hora y lugar",
                "Peticiones y agradecimientos en registro cortés",
                "Small talk sobre el fin de semana y los planes",
                "Una llamada telefónica con una petición concreta",
                "Síntomas descritos en la consulta médica",
                "Reserva de una mesa o de una habitación",
                "Conversación sobre el trabajo y los estudios",
                "Disculpa y reacción ante un retraso",
                "Despedida y buenos deseos para el futuro",
            ],
            middle: [
                "Comentario de las noticias y los eventos de la semana",
                "Opinión sobre una película o un libro",
                "Planes de vacaciones y reservas pendientes",
                "Presupuesto y gastos de la vida diaria",
                "Reclamación de un servicio y búsqueda de solución",
                "Conversación sobre un estilo de vida saludable",
                "Tecnología y dispositivos de uso diario",
                "Una reunión acordada con los colegas",
                "Mudanza y alquiler de una vivienda",
                "Estudios y formación continua en la conversación",
                "Rechazo cortés con una alternativa",
                "Tradiciones y fiestas del calendario",
                "Ecología y hábitos de consumo",
                "Un problema contado con petición de consejo",
                "Continuidad de la charla con preguntas y reacciones",
            ],
            advanced: [
                "Tendencias sociales y sus causas en el debate",
                "Discusión razonada sobre la política de la empresa",
                "Dilemas éticos en la tecnología",
                "Negociación de cooperación y alianza",
                "Causas y efectos del cambio económico",
                "Diferencias culturales en el entorno profesional",
                "Comentarios constructivos a un colega",
                "Planes a largo plazo y sus riesgos",
                "El papel de la educación en la sociedad",
                "Medios de comunicación y credibilidad de las fuentes",
                "Presentación de un proyecto ante el público",
                "Desarrollo sostenible y gestión de recursos",
                "Moderación de un debate y conclusiones",
                "Réplica a la crítica con argumentos",
                "Productividad personal y equilibrio con el trabajo",
            ],
        },
    },
};

/** Трек темы: темы полосы в фиксированном порядке. Второй уровень полосы идёт со сдвигом, поэтому A1 ≠ A2. */
export function trackFor(
    locale: PlanLocale,
    level: LessonLevel,
    mode: LessonMode
): readonly string[] {
    const band = bandOf(level);
    const topics = TOPIC_CATALOG[locale][mode][band];
    const shift = LEVELS_BY_BAND[band].indexOf(level) * Math.ceil(topics.length / 2);

    return shift === 0 ? topics : [...topics.slice(shift), ...topics.slice(0, shift)];
}
