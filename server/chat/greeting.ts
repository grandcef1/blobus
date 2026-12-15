// ARCHITECT: приветствие репетитора — canned-сообщение, которое сервер вставляет в новую сессию: первый экран
// чата не пустой, а история начинается с реплики ассистента. Текст собирается по локали профиля, поэтому
// персона и режим видны сразу, а модель за приветствие не платит (§16.9).
// ARCHITECT: сбой вставки не отменяет созданную сессию — чат работает и без приветствия, поэтому вызывающий
// гасит ошибку строкой лога без текста сообщения и PII (§16.11).
import { z } from "zod";

import { buildLessonPlan, modeOf, LESSON_LEVELS } from "./lessonPlan.ts";
import type { LessonLevel, LessonPlan, PlanLocale } from "./lessonPlan.ts";
import { sceneSetting, sceneOpening } from "./lessonCatalog.ts";
import { loadRoadmap } from "./roadmap.ts";
import { buildLessonState } from "./lessonState.ts";
import type { createServiceClient } from "../supabase.ts";
import { traitsFor } from "../tutorCatalog.ts";
import type { Tutor } from "../tutorCatalog.ts";
import type { ExplanationLocale } from "./prompt.ts";
import { ruleTheory } from "./ruleTheory.ts";
import type { RuleTheory } from "./ruleTheory.ts";
import { lessonActivity } from "./lessonActivities.ts";

type ServiceClient = ReturnType<typeof createServiceClient>;

/** Короткие названия режимов: подписи интерфейса живут на клиенте, приветствию нужен собственный текст. */
const MODE_LABELS: Record<ExplanationLocale, Record<string, string>> = {
    ru: {
        interview: "собеседование",
        speaking: "разговор",
        grammar: "грамматика",
        general: "общий английский",
    },
    en: {
        interview: "interview prep",
        speaking: "speaking",
        grammar: "grammar",
        general: "general English",
    },
    es: {
        interview: "entrevista",
        speaking: "conversación",
        grammar: "gramática",
        general: "inglés general",
    },
};

export interface GreetingDraft {
    readonly tutor: Tutor;
    readonly mode: string;
    readonly locale: ExplanationLocale;
    /** План урока: цель и правило объявляет первое сообщение; null — плана нет, приветствие короче. */
    readonly plan: LessonPlan | null;
}

// ARCHITECT: цель и правило урока называет первое сообщение репетитора — их пишет сервер, а не модель:
// объявление есть с первого экрана, и оно не стоит ни одного токена (§16.9). Целевые слова сюда не попадают
// никогда: подсказка списком в начале урока убила бы упражнения.
const PLAN_LINES: Record<PlanLocale, (plan: LessonPlan) => string> = {
    ru: (plan) => `Цель урока: ${plan.goal} Правило урока: ${plan.rule}.`,
    en: (plan) => `Lesson goal: ${plan.goal} Focus rule: ${plan.rule}.`,
    es: (plan) => `Objetivo de la lección: ${plan.goal} Regla: ${plan.rule}.`,
};

// ARCHITECT: черты характера есть только в русском каталоге, поэтому их цитирует только русское приветствие:
// выдумывать переводы персонажей десяти репетиторов в задаче не за чем (§5.4 — один источник правды).
/** Приветствие: имя репетитора, режим занятия, цель и правило урока. Первого задания здесь нет: его отдаёт сервер. */
export function buildGreeting(input: GreetingDraft): string {
    const mode = MODE_LABELS[input.locale][input.mode] ?? input.mode;
    const traits = input.tutor.persona.traits.join(", ");
    const planLine = input.plan === null ? "" : ` ${PLAN_LINES[input.locale](input.plan)}`;

    if (input.locale === "ru")
        return `Я ${input.tutor.name}, твой репетитор: ${traits}. Режим занятия: ${mode}.${planLine}`;

    if (input.locale === "es")
        return `Soy ${input.tutor.name}, tu tutor. Modo de la lección: ${mode}.${planLine}`;

    return `I am ${input.tutor.name}, your tutor. Lesson mode: ${mode}.${planLine}`;
}

export interface OpeningInput {
    readonly sceneId: string;
    readonly level: LessonLevel;
    readonly locale: PlanLocale;
}

/** Структура первого сообщения-карточки: личность репетитора, урок и первое задание с примером. */
export type LessonOpening = {
    readonly theory?: RuleTheory;
    readonly tutorId: string;
    readonly mode: string;
    readonly goal: string;
    readonly rule: string;
    readonly scene: string;
    readonly task: string;
    readonly example: string;
    readonly translation: string | null;
    readonly traits: string[];
};

export interface LessonGreetingInput {
    readonly tutor: Tutor;
    readonly mode: string;
    readonly locale: PlanLocale;
    readonly plan: LessonPlan;
    readonly sceneId: string;
    readonly level: LessonLevel;
}

/** Текст-носитель и структура карточки знакомства: старый клиент видит задание, новый — карточку. */
export interface LessonGreeting {
    readonly content: string;
    readonly opening: LessonOpening;
}

/**
 * Первое сообщение урока: одно сообщение — приветствие, цель и правило урока плюс открывающий вопрос сцены.
 * content несёт и приветствие, и первое задание, а payload.opening — их структуру (§ ТЗ-9).
 */
export function buildLessonGreeting(input: LessonGreetingInput): LessonGreeting {
    const opening = sceneOpening(input.sceneId);
    const theory = ruleTheory(input.plan.rule, input.locale);
    const focused =
        theory === null
            ? null
            : lessonActivity({
                  opening: true,
                  rule: input.plan.rule,
                  seed: input.sceneId,
                  seedPosition: 0,
                  mode: input.plan.mode,
                  level: input.level,
                  locale: input.locale,
                  turnIndex: 1,
                  patterns: [],
                  shownWords: [],
              });
    const task = buildOpening({
        sceneId: input.sceneId,
        level: input.level,
        locale: input.locale,
    });
    const greeting = buildGreeting({
        tutor: input.tutor,
        mode: input.mode,
        locale: input.locale,
        plan: input.plan,
    });

    return {
        content: [
            greeting,
            ...(theory === null ? [] : [theory.explanation, theory.formula, ...theory.examples]),
            focused?.frame ?? task,
        ].join("\n"),
        opening: {
            ...(theory === null ? {} : { theory }),
            tutorId: input.tutor.id,
            mode: MODE_LABELS[input.locale][input.mode] ?? input.mode,
            goal: input.plan.goal,
            rule: input.plan.rule,
            scene: sceneSetting(input.sceneId, input.locale),
            task: focused?.frame ?? opening?.en ?? "",
            example: focused?.example ?? "",
            translation:
                focused === null
                    ? input.locale === "en"
                        ? null
                        : (opening?.[input.locale] ?? null)
                    : focused.frameTranslation,
            traits: [...traitsFor(input.tutor.id, input.locale)],
        },
    };
}

/**
 * Открывающее задание урока: короткий вопрос сервера по сцене (не викторина и не повтор за образцом).
 * Для A1-A2 второй строкой идёт перевод на язык объяснений (если он не совпал с английским); B1+ — без
 * перевода. Чистая функция: собирается без БД и без модели, поэтому её проверяет greeting.test.ts.
 */
export function buildOpening(input: OpeningInput): string {
    const opening = sceneOpening(input.sceneId);

    if (opening === null) return "";

    const translation = opening[input.locale];

    if ((input.level === "A1" || input.level === "A2") && translation !== opening.en)
        return `${opening.en}\n${translation}`;

    return opening.en;
}

const LessonRowSchema = z.strictObject({ id: z.uuid() });

/** Уровень теста: тот же набор, что в placement_results; строка обязательна для плана урока. */
const PlacementRowSchema = z.strictObject({ level: z.enum(LESSON_LEVELS) });

const ProfileRowSchema = z.strictObject({
    locale: z.enum(["ru", "en", "es"]),
    daily_minutes: z.number().int().min(5).max(120),
});

export interface GreetingInput {
    readonly userId: string;
    readonly sessionId: string;
    readonly tutor: Tutor;
    readonly mode: string;
}

/** Вставляет приветствие в новый урок сессии: сообщение сразу видно в истории этой же сессии. */
export async function writeSessionGreeting(
    client: ServiceClient,
    input: GreetingInput
): Promise<void> {
    const profile = await client
        .from("profiles")
        .select("locale, daily_minutes")
        .eq("id", input.userId)
        .maybeSingle();

    if (profile.error !== null) throw profile.error;

    const row = ProfileRowSchema.safeParse(profile.data);

    // ARCHITECT: строку профиля заводит триггер handle_new_user: её отсутствие — аномалия, а не отказ запроса,
    // поэтому ошибка уходит вызывающему и гасится там (сессия уже создана).
    if (!row.success) throw row.error;

    // ARCHITECT: план урока формируется здесь, вместе с уроком: без уровня теста его не собрать, а сам
    // результат теста для чата обязателен (роутер чата отвечает 403). Отсутствие строки — не отказ
    // приветствия: урок остаётся без плана, а чат до теста уровня всё равно не открывается.
    const placement = await client
        .from("placement_results")
        .select("level")
        .eq("user_id", input.userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (placement.error !== null) throw placement.error;

    const placementRow = PlacementRowSchema.safeParse(placement.data);
    const plan = placementRow.success
        ? buildLessonPlan({
              level: placementRow.data.level,
              mode: modeOf(input.mode),
              locale: row.data.locale,
              // ARCHITECT: план ведёт дорожная карта ученика: правило и слова берутся из его прошлых уроков и
              // словаря, поэтому второй урок не повторяет первый (§ дорожная карта).
              roadmap: await loadRoadmap(client, {
                  userId: input.userId,
                  level: placementRow.data.level,
                  mode: modeOf(input.mode),
                  locale: row.data.locale,
              }),
          })
        : null;
    // ARCHITECT: открывающее задание сервер пишет сам, вместе с приветствием, поэтому сцену и состояние
    // движка фиксируем здесь же: сцена первого хода совпадёт, а opening больше не выдаётся (§ лекция, старт).
    // ARCHITECT: стартовые слабые паттерны и правило урока приходят из карты внутри плана, поэтому состояние
    // собирается из него как есть: отдельной передачи не нужно (§ канон ТЗ-10).
    const scene =
        plan === null || !placementRow.success
            ? null
            : buildLessonState({
                  level: placementRow.data.level,
                  mode: modeOf(input.mode),
                  locale: row.data.locale,
                  plan,
                  turnsLeft: 0,
              });
    const opening =
        scene === null || !placementRow.success
            ? ""
            : buildOpening({
                  sceneId: scene.seed,
                  level: placementRow.data.level,
                  locale: row.data.locale,
              });
    // ARCHITECT: первое сообщение — карточка знакомства: Матовая панель без blur, а content остаётся заданием,
    // чтобы старые клиенты видели текст. Без плана/сцены карточку собрать не из чего — остаётся словесное
    // приветствие (§ ТЗ-4).
    const greeting =
        plan !== null && scene !== null && placementRow.success
            ? buildLessonGreeting({
                  tutor: input.tutor,
                  mode: input.mode,
                  locale: row.data.locale,
                  plan,
                  sceneId: scene.seed,
                  level: placementRow.data.level,
              })
            : null;
    const firstTask = greeting?.opening.task ?? opening;
    const document =
        plan === null
            ? null
            : {
                  plan,
                  state:
                      scene === null || firstTask === "" ? scene : { ...scene, opening: firstTask },
              };

    const created = await client
        .from("lessons")
        .insert({
            session_id: input.sessionId,
            daily_minutes: row.data.daily_minutes,
            plan: document,
        })
        .select("id")
        .single();

    if (created.error !== null) throw created.error;

    const lesson = LessonRowSchema.safeParse(created.data);

    if (!lesson.success) throw lesson.error;

    // ARCHITECT: первое сообщение ровно одно: приветствие и открывающий вопрос живут в одной реплике, поэтому
    // карточка знакомства и задание не разъезжаются при перезагрузке ленты (§ ТЗ-9).
    const inserted = await client.from("messages").insert({
        lesson_id: lesson.data.id,
        role: "assistant",
        content:
            greeting === null
                ? buildGreeting({
                      tutor: input.tutor,
                      mode: input.mode,
                      locale: row.data.locale,
                      plan,
                  })
                : greeting.content,
        payload:
            greeting === null
                ? { tutorId: input.tutor.id, voiceId: input.tutor.voiceId }
                : {
                      tutorId: input.tutor.id,
                      voiceId: input.tutor.voiceId,
                      opening: greeting.opening,
                      task: greeting.opening.task,
                      taskTranslation: greeting.opening.translation,
                  },
    });

    if (inserted.error !== null) throw inserted.error;
}
