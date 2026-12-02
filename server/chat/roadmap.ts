// ARCHITECT: дорожная карта ученика — память между уроками: следующее правило и целевые слова берутся из
// пройденного, а не повторяются каждый урок. Ядро модуля чистое (вход — история уроков и словарь), поэтому
// проверяется без БД, а чтение истории живёт рядом одной функцией: источник правды один (§16.8).
import { bandWordPool, LESSON_WORD_COUNT, modeRule } from "./lessonPlan.ts";
import type { LessonLevel, LessonMode, PlanLocale, PlanRoadmap } from "./lessonPlan.ts";
import { readLessonDocument } from "./lessonState.ts";
import type { createServiceClient } from "../supabase.ts";

type ServiceClient = ReturnType<typeof createServiceClient>;

/** Сколько прошлых уроков читает карта: дальше круг правил замыкается, и глубже история не нужна. */
export const ROADMAP_HISTORY_LESSONS = 10;
/** Сколько слов словаря читает карта: целевых слов всё равно пять, поэтому хвост словаря не нужен. */
export const ROADMAP_KNOWN_WORDS = 200;

/** Следующие правила режима: круг длиннее трёх, поэтому подряд правило не повторяется. */
const EXTRA_RULES: Record<PlanLocale, Record<LessonMode, readonly string[]>> = {
    ru: {
        interview: ["ответы на неудобные вопросы", "история успеха в трёх шагах"],
        speaking: ["Present Continuous для момента речи", "Past Simple для рассказа о прошлом"],
        grammar: ["Past Simple и правильные глаголы", "вопросы и отрицания в Past Simple"],
        general: ["вежливые просьбы и вопросы", "small talk: погода, планы, выходные"],
    },
    en: {
        interview: ["handling difficult questions", "your success story in three steps"],
        speaking: ["Present Continuous for right now", "Past Simple for telling about the past"],
        grammar: ["Past Simple with regular verbs", "questions and negatives in Past Simple"],
        general: ["polite requests and questions", "small talk: weather, plans, weekend"],
    },
    es: {
        interview: ["responder a preguntas difíciles", "tu historia de éxito en tres pasos"],
        speaking: ["Present Continuous para el momento", "Past Simple para contar el pasado"],
        grammar: ["Past Simple con verbos regulares", "preguntas y negaciones en Past Simple"],
        general: ["peticiones y preguntas corteses", "small talk: tiempo, planes, fin de semana"],
    },
};

/** Круг правил режима: первым идёт правило плана (lessonPlan.MODE_RULES), дальше — следующие темы урока. */
export function ruleCycle(locale: PlanLocale, mode: LessonMode): readonly string[] {
    return [modeRule(locale, mode), ...EXTRA_RULES[locale][mode]];
}

export interface RoadmapInput {
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
    /** Правила прошлых уроков ученика: по последнему карта двигает круг правил. */
    readonly pastRules?: readonly string[];
    /** Целевые слова прошлых уроков: повторять их в новом уроке не нужно. */
    readonly pastWords?: readonly string[];
    /** Словарь ученика: изученное слово целевым не становится. */
    readonly knownWords?: readonly string[];
}

/**
 * Дорожная карта урока: правило, целевые слова и тема следующего занятия. Круг правил идёт по порядку, а
 * слова берутся из пула полосы минус пройденные и уже изученные. Чистая функция: те же входы — та же карта.
 */
export function buildRoadmap(input: RoadmapInput): PlanRoadmap {
    const cycle = ruleCycle(input.locale, input.mode);
    const passed = [...(input.pastRules ?? [])].reverse().find((rule) => cycle.includes(rule));
    const at = passed === undefined ? 0 : (cycle.indexOf(passed) + 1) % cycle.length;
    const taken = new Set(
        [...(input.pastWords ?? []), ...(input.knownWords ?? [])].map((word) => word.toLowerCase())
    );
    const pool = bandWordPool(input.level);
    const fresh = pool.filter((word) => !taken.has(word.toLowerCase()));

    return {
        rule: cycle[at] as string,
        // ARCHITECT: пул исчерпан — урок берёт первые пять слов: урок без слов не бывает, а повтор слова
        // ученик уже видел карточкой, поэтому словарь от этого не страдает.
        targetWords: (fresh.length >= LESSON_WORD_COUNT ? fresh : pool).slice(0, LESSON_WORD_COUNT),
        nextTopic: cycle[(at + 1) % cycle.length] as string,
    };
}

export interface RoadmapLoadInput {
    readonly userId: string;
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
}

/**
 * Дорожная карта по истории ученика: правила и целевые слова его прошлых уроков плюс его словарь. Чтение
 * идёт сервисным клиентом после проверки владения сессией, поэтому чужие уроки в карту не попадают (§16.5).
 */
export async function loadRoadmap(
    client: ServiceClient,
    input: RoadmapLoadInput
): Promise<PlanRoadmap> {
    const lessons = await client
        .from("lessons")
        .select("plan, sessions!inner(user_id)")
        .eq("sessions.user_id", input.userId)
        .order("started_at", { ascending: false })
        .limit(ROADMAP_HISTORY_LESSONS);

    if (lessons.error !== null) throw lessons.error;

    const pastRules: string[] = [];
    const pastWords: string[] = [];

    for (const row of lessons.data ?? []) {
        const plan = readLessonDocument(row.plan)?.plan;

        if (plan === undefined) continue;

        pastRules.push(plan.rule);
        pastWords.push(...plan.targetWords);
    }

    const words = await client
        .from("vocabulary")
        .select("term")
        .eq("user_id", input.userId)
        .limit(ROADMAP_KNOWN_WORDS);

    if (words.error !== null) throw words.error;

    return buildRoadmap({
        level: input.level,
        mode: input.mode,
        locale: input.locale,
        pastRules,
        pastWords,
        knownWords: (words.data ?? []).map((row) => row.term),
    });
}
