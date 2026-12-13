// ARCHITECT: дорожная карта ученика — память между уроками по освоенности, а не по кругу: неосвоенная тема
// возвращается на закрепление, слабые паттерны переходят в новый урок, а слова берутся из того, что ученик
// видел, но не употребил. Ядро чистое (вход — история уроков и словарь), поэтому проверяется без БД (§16.8).
import { bandWordPool, LESSON_WORD_COUNT, trackFor } from "./lessonPlan.ts";
// ARCHITECT: стоп-лист служебных слов лежит в каталоге урока: им же фильтруется авто-слово (server/routes/chat.ts),
// поэтому список один, а целевые слова урока не становятся служебными (§ ТЗ-30).
import { AUTO_WORD_STOP_LIST } from "./lessonCatalog.ts";
// ARCHITECT: каталог тем лежит рядом с планом (lessonPlan), а карта переиспользует его трек — зависимость идёт
// в одну сторону (roadmap → lessonPlan), поэтому цикла модулей нет.
export { TOPIC_CATALOG, trackFor } from "./lessonPlan.ts";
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

/**
 * Тема повторяется, только если прошлый урок её не освоил и она не идёт вторым разом подряд: неосвоенная тема
 * занимает не больше двух уроков кряду (§ канон ТЗ-27).
 */
function repeatsRule(track: readonly string[], past: readonly RoadmapLesson[]): boolean {
    const last = past[0];
    const before = past[1];

    return (
        last !== undefined &&
        !last.mastered &&
        track.includes(last.rule) &&
        (before === undefined || before.rule !== last.rule)
    );
}

/** Весь трек пройден: берём самое слабое по паттернам, при равенстве — наименее недавно использованное. */
function weakestRule(track: readonly string[], past: readonly RoadmapLesson[]): string {
    const rank = (rule: string): { readonly weak: number; readonly recentAt: number } => {
        const used = past.filter((lesson) => lesson.rule === rule);
        const weak = used
            .slice(0, WEAK_HISTORY_LESSONS)
            .reduce((total, lesson) => total + lesson.weakPatterns.length, 0);
        const recentAt = past.findIndex((lesson) => lesson.rule === rule);

        return { weak, recentAt: recentAt < 0 ? Number.MAX_SAFE_INTEGER : recentAt };
    };
    const ranked = [...track].sort((left, right) => {
        const leftRank = rank(left);
        const rightRank = rank(right);

        return (
            rightRank.weak - leftRank.weak ||
            rightRank.recentAt - leftRank.recentAt ||
            track.indexOf(left) - track.indexOf(right)
        );
    });

    return ranked[0] ?? (track[0] as string);
}

/**
 * Тема следующего урока: закрепление неосвоенной, следующая неосвоенная тема трека или самое слабое из
 * исчерпанного трека. Пока в треке есть неосвоенные темы, освоенная не возвращается (§ канон ТЗ-24).
 */
function pickRule(track: readonly string[], past: readonly RoadmapLesson[]): string {
    const last = past[0];

    if (last === undefined) return track[0] as string;
    if (repeatsRule(track, past)) return last.rule;

    const mastered = new Set(past.filter((lesson) => lesson.mastered).map((lesson) => lesson.rule));

    // ARCHITECT: раз тема не повторяется, прошлая тема на этом шаге исключается — повтор не длится дольше двух
    // уроков, даже если тема ещё не освоена (§ канон ТЗ-27).
    if (!last.mastered) mastered.add(last.rule);

    return track.find((topic) => !mastered.has(topic)) ?? weakestRule(track, past);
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
    // ARCHITECT: пул очищен от служебных слов: артикль или местоимение целевым словом урока не становится (§ ТЗ-30).
    const pool = bandWordPool(level).filter((word) => !AUTO_WORD_STOP_LIST.has(word.toLowerCase()));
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
    // употребил, дальше — новые из пула полосы. Пять слов урок получает всегда (§ канон ТЗ-10). Служебные слова
    // из истории в целевые не возвращаются (§ ТЗ-30).
    const seen = (past[0]?.words ?? [])
        .filter(
            (item) =>
                item.status !== "hidden" &&
                item.status !== "produced" &&
                pool.includes(item.word) &&
                !AUTO_WORD_STOP_LIST.has(item.word.toLowerCase())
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
    const track = trackFor(input.locale, input.level, input.mode);
    const past = input.pastLessons ?? [];
    const repeat = repeatsRule(track, past);
    const rule = pickRule(track, past);

    return {
        rule,
        targetWords: pickWords(input.level, past, input.knownWords ?? [], repeat),
        // ARCHITECT: тема следующего урока считается как освоенная уже сейчас: ученик не должен слышать обещание
        // той же темы, которую только что прошёл, — следующий урок идёт по другой теме (§ ТЗ-27).
        nextTopic: pickRule(track, withCurrent(rule, past, true)),
        weakPatterns: pickWeakPatterns(past),
    };
}

/**
 * Тема следующего урока на момент финала: считается по фактической освоенности текущего урока и истории прошлых
 * занятий, а не по обещанию, зафиксированному на старте (§ ТЗ-31). Текущий урок входит в историю первым с его
 * реальной освоенностью: неосвоенная тема уступает следующей неосвоенной и не обещается повторно.
 */
export function nextTopicAfter(
    locale: PlanLocale,
    level: LessonLevel,
    mode: LessonMode,
    currentRule: string,
    mastered: boolean,
    past: readonly RoadmapLesson[]
): string {
    return pickRule(trackFor(locale, level, mode), [
        { rule: currentRule, mastered, weakPatterns: [], words: [] },
        ...past,
    ]);
}

export interface RoadmapLoadInput {
    readonly userId: string;
    readonly level: LessonLevel;
    readonly mode: LessonMode;
    readonly locale: PlanLocale;
}

/** Прошлый урок с id строки: текущий урок исключается по нему при расчёте темы итога (§ ТЗ-31). */
export interface RoadmapHistoryLesson extends RoadmapLesson {
    readonly id: string;
}

/**
 * История уроков глазами карты: свежие первыми, с id строки. Чтение идёт сервисным клиентом после проверки
 * владения сессией, а битая строка пропускается: чужой записи урок не падает (§16.5, §16.13).
 */
export async function loadRoadmapLessons(
    client: ServiceClient,
    input: RoadmapLoadInput
): Promise<RoadmapHistoryLesson[]> {
    const lessons = await client
        .from("lessons")
        .select("id, plan, sessions!inner(user_id)")
        .eq("sessions.user_id", input.userId)
        .order("started_at", { ascending: false })
        .limit(ROADMAP_HISTORY_LESSONS);

    if (lessons.error !== null) throw lessons.error;

    const history: RoadmapHistoryLesson[] = [];

    for (const row of lessons.data ?? []) {
        const document = readLessonDocument(row.plan);

        if (document === null) continue;

        const { plan, state } = document;

        history.push({
            id: row.id,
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

    return history;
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
    const pastLessons = await loadRoadmapLessons(client, input);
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
