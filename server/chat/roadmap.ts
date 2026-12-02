// ARCHITECT: дорожная карта ученика — память между уроками по освоенности, а не по кругу: неосвоенное правило
// возвращается на закрепление, слабые паттерны переходят в новый урок, а слова берутся из того, что ученик
// видел, но не употребил. Ядро чистое (вход — история уроков и словарь), поэтому проверяется без БД (§16.8).
import { bandWordPool, LESSON_WORD_COUNT, modeRule } from "./lessonPlan.ts";
import type { LessonLevel, LessonMode, PlanLocale, PlanRoadmap } from "./lessonPlan.ts";
import { readLessonDocument } from "./lessonState.ts";
import { WEAK_PATTERN_LIMIT } from "./lessonState.ts";
import type { LessonWordStatus } from "./lessonState.ts";
import type { createServiceClient } from "../supabase.ts";

type ServiceClient = ReturnType<typeof createServiceClient>;

/** Сколько прошлых уроков читает карта: освоенность и слабые паттерны видны глубже, чем пять уроков. */
export const ROADMAP_HISTORY_LESSONS = 20;
/** Слабые паттерны собираются с последних пяти уроков: дальше они уже не про этого ученика. */
export const WEAK_HISTORY_LESSONS = 5;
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

/** Слово прошлого урока: термин и статус — по статусу видно, что ученик видел, но не употребил сам. */
export interface RoadmapWord {
    readonly word: string;
    readonly status: LessonWordStatus;
}

/** Прошлый урок глазами карты: правило, освоенность, слабые паттерны и слова со статусами. */
export interface RoadmapLesson {
    readonly rule: string;
    readonly mastered: boolean;
    readonly weakPatterns: readonly string[];
    readonly words: readonly RoadmapWord[];
}

export interface RoadmapInput {
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
    /** Прошлые уроки, свежие первыми: из них берётся правило, освоенность, паттерны и слова. */
    readonly pastLessons?: readonly RoadmapLesson[];
    /** Словарь ученика: изученное слово целевым не становится. */
    readonly knownWords?: readonly string[];
}

/** История с текущим уроком первой строкой: по ней считается тема следующего занятия. */
function withCurrent(
    rule: string,
    past: readonly RoadmapLesson[],
    mastered: boolean
): RoadmapLesson[] {
    return [{ rule, mastered, weakPatterns: [], words: [] }, ...past];
}

/** Последний урок закрыт, а правило не освоено — оно возвращается на закрепление (§ канон ТЗ-10). */
function repeatsRule(cycle: readonly string[], past: readonly RoadmapLesson[]): boolean {
    const last = past[0];

    return last !== undefined && !last.mastered && cycle.includes(last.rule);
}

/** Все правила освоены: берём самое слабое по паттернам, при равенстве — наименее недавно использованное. */
function weakestRule(cycle: readonly string[], past: readonly RoadmapLesson[]): string {
    const rank = (rule: string): { readonly weak: number; readonly recentAt: number } => {
        const used = past.filter((lesson) => lesson.rule === rule);
        const weak = used
            .slice(0, WEAK_HISTORY_LESSONS)
            .reduce((total, lesson) => total + lesson.weakPatterns.length, 0);
        const recentAt = past.findIndex((lesson) => lesson.rule === rule);

        return { weak, recentAt: recentAt < 0 ? Number.MAX_SAFE_INTEGER : recentAt };
    };
    const ranked = [...cycle].sort((left, right) => {
        const leftRank = rank(left);
        const rightRank = rank(right);

        return (
            rightRank.weak - leftRank.weak ||
            rightRank.recentAt - leftRank.recentAt ||
            cycle.indexOf(left) - cycle.indexOf(right)
        );
    });

    return ranked[0] ?? (cycle[0] as string);
}

/** Правило следующего урока: закрепление, следующее неосвоенное или самое слабое из круга. */
function pickRule(cycle: readonly string[], past: readonly RoadmapLesson[]): string {
    const last = past[0];

    if (last === undefined) return cycle[0] as string;
    if (repeatsRule(cycle, past)) return last.rule;

    const mastered = new Set(past.filter((lesson) => lesson.mastered).map((lesson) => lesson.rule));
    const at = cycle.indexOf(last.rule);

    for (let step = 1; step <= cycle.length; step += 1) {
        const candidate = cycle[(at + step + cycle.length) % cycle.length] as string;

        if (!mastered.has(candidate)) return candidate;
    }

    return weakestRule(cycle, past);
}

/** Слабые паттерны последних уроков: их урок возвращает в проверку с самого старта. */
function pickWeakPatterns(past: readonly RoadmapLesson[]): string[] {
    const patterns = past.slice(0, WEAK_HISTORY_LESSONS).flatMap((lesson) => lesson.weakPatterns);

    return [...new Set(patterns)].slice(0, WEAK_PATTERN_LIMIT);
}

/** Целевые слова урока: при закреплении — сначала виденные, но не употреблённые, затем новые из пула. */
function pickWords(
    level: LessonLevel,
    past: readonly RoadmapLesson[],
    knownWords: readonly string[],
    repeat: boolean
): string[] {
    const pool = bandWordPool(level);
    const taken = new Set(knownWords.map((word) => word.toLowerCase()));
    const freshPool = pool.filter((word) => !taken.has(word.toLowerCase()));

    if (!repeat) {
        const used = new Set(
            [...past.flatMap((lesson) => lesson.words.map((item) => item.word)), ...knownWords].map(
                (word) => word.toLowerCase()
            )
        );
        const fresh = pool.filter((word) => !used.has(word.toLowerCase()));

        return (fresh.length >= LESSON_WORD_COUNT ? fresh : pool).slice(0, LESSON_WORD_COUNT);
    }

    // ARCHITECT: закрепление правила идёт по своим словам: сначала те, что ученик видел карточкой, но сам не
    // употребил, дальше — новые из пула полосы. Пять слов урок получает всегда (§ канон ТЗ-10).
    const seen = (past[0]?.words ?? [])
        .filter(
            (item) =>
                item.status !== "hidden" && item.status !== "produced" && pool.includes(item.word)
        )
        .map((item) => item.word);
    const words = [...seen, ...freshPool.filter((word) => !seen.includes(word))];

    return (words.length >= LESSON_WORD_COUNT ? words : pool).slice(0, LESSON_WORD_COUNT);
}

/**
 * Дорожная карта урока по освоенности: неосвоенное правило возвращается на закрепление, освоенное — уступает
 * следующему неосвоенному, а когда освоен весь круг, урок берёт самое слабое правило. Чистая функция: те же
 * входы — та же карта (§ канон ТЗ-10).
 */
export function buildRoadmap(input: RoadmapInput): PlanRoadmap {
    const cycle = ruleCycle(input.locale, input.mode);
    const past = input.pastLessons ?? [];
    const repeat = repeatsRule(cycle, past);
    const rule = pickRule(cycle, past);

    return {
        rule,
        targetWords: pickWords(input.level, past, input.knownWords ?? [], repeat),
        // ARCHITECT: тема следующего урока — тот же канон с фактической освоенностью текущего: пока правило не
        // освоено, следующим будет оно же (закрепление), поэтому обещать другую тему нельзя (§ ТЗ-11).
        nextTopic: pickRule(cycle, withCurrent(rule, past, false)),
        weakPatterns: pickWeakPatterns(past),
    };
}

export interface RoadmapLoadInput {
    readonly userId: string;
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
}

/**
 * Дорожная карта по истории ученика: освоенность правил, слабые паттерны и слова прошлых уроков плюс его
 * словарь. Чтение идёт сервисным клиентом после проверки владения сессией (§16.5), а битая строка истории
 * пропускается: чужой записи урок не падает (§16.13).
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

    const pastLessons: RoadmapLesson[] = [];

    for (const row of lessons.data ?? []) {
        const document = readLessonDocument(row.plan);

        if (document === null) continue;

        const { plan, state } = document;

        pastLessons.push({
            rule: plan.rule,
            mastered: state?.rule.mastered === true,
            weakPatterns: state?.weak_patterns ?? [],
            // ARCHITECT: состояние урока старше плана может не иметь слов со статусами: тогда слово считается
            // скрытым, и карта не приписывает ученику того, чего он не видел (§16.13).
            words:
                state === null
                    ? plan.targetWords.map((word) => ({ word, status: "hidden" as const }))
                    : state.words.map((item) => ({ word: item.word, status: item.status })),
        });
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
        pastLessons,
        knownWords: (words.data ?? []).map((row) => row.term),
    });
}
