import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { primaryTutorIds } from "../activeTutors.ts";
import { verifiedAccessToken, verifiedUserId } from "../auth.ts";
import {
    buildLessonState,
    LESSON_REV_COLUMN,
    readLessonDocument,
    stateRevFilter,
} from "../chat/lessonState.ts";
import { modeOf } from "../chat/lessonPlan.ts";
import {
    classifyText,
    nextInsultStreak,
    COOLDOWN_SECONDS,
    INSULT_LIMIT,
} from "../chat/moderation.ts";
import type { Json } from "../database.types.ts";
import { errorEnvelope, type ErrorCode } from "../http.ts";
import { practiceLesson } from "../learning/v2/practice-lesson.ts";
import { classroomProvider, PracticeFailure } from "../learning/v2/classroom-provider.ts";
import { Rejection } from "../learning/v2/validation.ts";
import { openingFor } from "../learning/v2/classroom-summary.ts";
import { isFinish } from "../learning/v2/intents.ts";
import {
    PracticeStorageLimit,
    storePractice,
    unpackPractice,
} from "../learning/v2/classroom-storage.ts";
import { Course, Level, Locale, Mode, Result, type Tutor } from "../learning/v2/public.ts";
import { State } from "../learning/v2/internal.ts";
import { ExerciseAction, type View } from "../learning/v2/cafe-public.ts";
import { ExerciseConflict } from "../learning/v2/practice-training.ts";
import { createServiceClient, createUserClient } from "../supabase.ts";
import type { ChatEnv } from "./chat.ts";

type Client = ReturnType<typeof createServiceClient>;
type Lesson = Awaited<ReturnType<typeof practiceLesson>>;
type Line = { author: Tutor | "you"; text: string };
const activitySchema = z.strictObject({
    updatedAt: z.iso.datetime(),
    completedAt: z.iso.datetime().optional(),
    answers: z.array(z.strictObject({ rev: z.int().positive(), at: z.iso.datetime() })),
});
type Saved = {
    version: 1;
    course: Course;
    checkpoint: ReturnType<Lesson["checkpoint"]>;
    view: View;
    transcript: Line[];
    activity?: z.infer<typeof activitySchema>;
};
type Services = {
    env: ChatEnv;
    ownedSession: (
        db: Client,
        user: string,
        id: string
    ) => Promise<{ id: string; tutor_id: string; mode: string } | null>;
    start: (
        db: Client,
        user: string,
        session: { id: string; tutor_id: string; mode: string }
    ) => Promise<ErrorCode | null>;
    readModeration: (
        db: Client,
        user: string
    ) => Promise<{ insult_streak: number; cooldown_until: string | null }>;
    writeModeration: (
        db: Client,
        user: string,
        next: { insultStreak: number; cooldownUntil: string | null }
    ) => Promise<void>;
    cooldownSecondsLeft: (until: string | null) => number;
    readMonthTokens: (db: Client, user: string) => Promise<number>;
    readEntitlementLimits: (db: Client, user: string) => Promise<{ monthlyBudget: number }>;
    releaseMessage: (db: Client, user: string) => Promise<void>;
    isQuotaExhausted: (error: { message?: string } | null) => boolean;
};
const querySchema = z.strictObject({ sessionId: z.uuid(), ui: Locale.optional() });
const turnSchema = querySchema.extend({
    id: z.uuid(),
    revision: z.int().nonnegative(),
    course: Course,
    action: z.discriminatedUnion("kind", [
        ExerciseAction,
        z.strictObject({ kind: z.literal("answer"), text: z.string().trim().min(1).max(600) }),
        z.strictObject({
            kind: z.literal("help"),
            request: z.enum(["translate", "scaffold", "explain"]),
        }),
    ]),
});
const active = z.enum(primaryTutorIds);
const savedDocument = z.object({
    version: z.literal(1),
    course: Course,
    view: z.object({ result: Result }).passthrough(),
    checkpoint: z.object({ state: State }).passthrough(),
    activity: activitySchema.optional(),
    transcript: z.array(
        z.object({ author: z.union([active, z.literal("you")]), text: z.string() })
    ),
});
function savedLesson(plan: Json | null): Saved | undefined {
    if (!plan || typeof plan !== "object" || !("practiceV2" in plan)) return;
    // The complete checkpoint is private to the service. No route accepts one as input.
    const parsed = savedDocument.parse(unpackPractice(plan.practiceV2));
    if (parsed.course.mode !== parsed.checkpoint.state.mode) throw Error("PRACTICE_STATE");
    return parsed as Saved;
}
function asJson(value: unknown): NonNullable<Json> {
    return JSON.parse(JSON.stringify(value));
}

async function recentHistory(
    client: ReturnType<typeof createUserClient>,
    sessionId: string,
    current: string,
    tutor: Tutor
) {
    // Read through the learner's RLS client. Never submit the old chat or another
    // lesson to the model. The current transcript is in the same commit as the checkpoint.
    const rows = await client
        .from("lessons")
        .select("id")
        .eq("session_id", sessionId)
        .order("started_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(8);
    if (rows.error) throw rows.error;
    if (!rows.data.length) return [];
    const messages = await client
        .from("messages")
        .select("lesson_id,role,content,payload,created_at")
        .in(
            "lesson_id",
            rows.data.map((row) => row.id)
        )
        .order("created_at", { ascending: false })
        .limit(120);
    if (messages.error) throw messages.error;
    const history: Line[] = [];
    for (const row of messages.data.sort(
        (a, b) =>
            a.created_at.localeCompare(b.created_at) ||
            Number(a.role === "assistant") - Number(b.role === "assistant")
    )) {
        const payload = z
            .object({
                tutorId: z.string().optional(),
                engine: z.string().optional(),
                opening: z.unknown().optional(),
            })
            .safeParse(row.payload).data;
        if (row.lesson_id === current && (payload?.engine === "practice-v2" || payload?.opening))
            continue;
        if (row.role === "user" || row.role === "assistant")
            history.push({
                author:
                    row.role === "user"
                        ? "you"
                        : (active.safeParse(payload?.tutorId).data ?? tutor),
                text: row.content,
            });
    }
    return history;
}

export function classroom(services: Services) {
    return async (req: Request, res: Response) => {
        res.setHeader("Cache-Control", "private, no-store");
        function fail(status: number, code: ErrorCode) {
            res.status(status).json(errorEnvelope(code, res));
        }
        const input = req.method === "POST" ? turnSchema.safeParse(req.body) : undefined;
        const query = querySchema.safeParse(
            req.method === "POST" ? { sessionId: input?.data?.sessionId } : req.query
        );
        if (!query.success || (input && !input.success)) return fail(400, "BAD_REQUEST");
        const turn = input?.data;
        const { env } = services;
        const user = verifiedUserId(res);
        const db = createServiceClient(env);
        const session = await services.ownedSession(db, user, query.data.sessionId);
        if (!session) return fail(404, "NOT_FOUND");
        const mode = Mode.safeParse(session.mode);
        if (!mode.success || (turn && turn.course.mode !== mode.data))
            return fail(400, "BAD_REQUEST");
        const tutor = active.safeParse(session.tutor_id).data ?? "miya";
        const latest = () =>
            db
                .from("lessons")
                .select("id,plan")
                .eq("session_id", session.id)
                .order("started_at", { ascending: false })
                .order("id", { ascending: false })
                .limit(1)
                .maybeSingle();
        const [last, placement, profile] = await Promise.all([
            latest(),
            db
                .from("placement_results")
                .select("level")
                .eq("user_id", user)
                .order("created_at", { ascending: false })
                .order("id", { ascending: false })
                .limit(1)
                .maybeSingle(),
            db.from("profiles").select("locale,preferences").eq("id", user).maybeSingle(),
        ]);
        if (last.error || placement.error || profile.error)
            throw last.error ?? placement.error ?? profile.error;
        const level = Level.safeParse(placement.data?.level).data;
        if (!profile.data) return fail(403, "FORBIDDEN");
        if (!level) return fail(403, "PRACTICE_PLACEMENT_REQUIRED");
        const profileLocale = Locale.parse(profile.data.locale);
        const ui = turn?.ui ?? query.data.ui ?? profileLocale;
        const explain =
            z.object({ explanationLocale: Locale.optional() }).safeParse(profile.data.preferences)
                .data?.explanationLocale ?? profileLocale;
        const autoCorrection =
            z.object({ autoCorrection: z.boolean().optional() }).safeParse(profile.data.preferences)
                .data?.autoCorrection ?? true;
        let row = last.data;
        let document = readLessonDocument(row?.plan);
        const saved = savedLesson(row?.plan ?? null);
        const course = saved?.course ?? turn?.course ?? Course.parse({ mode: mode.data });
        if (course.mode !== mode.data) return fail(409, "LESSON_CONFLICT");
        const id = row?.id ?? session.id;
        const revision = document?.state?.rev ?? 0;
        const current = saved?.view;
        const packet = (view: View, activity = saved?.activity) => ({
            ...view,
            tutor,
            locale: explain,
            acceptedAnswers: activity?.answers.length,
            completedAt: activity?.completedAt,
            id,
            revision,
            level,
            engine: "practice-v2",
        });
        if (!turn) {
            const initial =
                current ??
                (
                    await practiceLesson(
                        "",
                        {
                            live: true,
                            profile: { level, tutor, ui, explain },
                            generate: async () => null,
                        },
                        course,
                        "lesson"
                    )
                ).initial;
            const history = await recentHistory(
                createUserClient(env, verifiedAccessToken(res)),
                session.id,
                id,
                tutor
            );
            const transcript = saved?.transcript ?? [
                { author: tutor, text: initial.result.speech },
            ];
            const opening = openingFor(mode.data, ui);
            const knownOpenings = Locale.options.map((locale) => openingFor(mode.data, locale));
            const lines = [...history, ...transcript]
                .filter((line) => !(line.author === "you" && line.text === "Finish."))
                .map((line) =>
                    line.author !== "you" && knownOpenings.includes(line.text)
                        ? { ...line, text: opening }
                        : line
                );
            res.json({ ...packet(initial), history: lines });
            return;
        }
        if (turn.id !== id || turn.revision !== revision) return fail(409, "LESSON_CONFLICT");
        if (saved?.checkpoint.state.phase === "Closed") return fail(409, "LESSON_CLOSED");
        const exercising = turn.action.kind === "exercise";
        if (turn.action.kind === "exercise" && current?.exercise?.id !== turn.action.id)
            return fail(409, "LESSON_CONFLICT");

        if (!saved && turn.action.kind === "answer" && isFinish(turn.action.text))
            return fail(400, "BAD_REQUEST");
        if (
            turn.action.kind === "help" &&
            (!current?.practice?.topic ||
                (course.mode === "interview" && course.format === "simulation") ||
                (course.mode === "speaking" && turn.action.request !== "scaffold") ||
                (turn.action.request === "translate" && explain === "en"))
        )
            return fail(400, "BAD_REQUEST");

        // A pre-upgrade closed lesson or an empty legacy session stays intact.
        // Reading an old link never spends a lesson or opens a provider connection.
        if (!row || !document || (document.state?.closed && !saved)) {
            const error = await services.start(db, user, session);
            if (error) return fail(error === "FORBIDDEN" ? 403 : 429, error);
            const fresh = await latest();
            if (fresh.error) throw fresh.error;
            row = fresh.data;
            document = readLessonDocument(row?.plan);
        }
        if (!row || !document) return fail(409, "LESSON_CONFLICT");
        const lessonId = row.id;
        const state =
            document.state ??
            buildLessonState({
                level,
                mode: modeOf(session.mode),
                locale: explain,
                plan: document.plan,
                turnsLeft: 25,
            });
        const data = saved
            ? storePractice(document.plan, state, saved)
            : { plan: document.plan, state };
        const lease = z.object({ practiceLease: z.string() }).safeParse(row.plan)
            .data?.practiceLease;
        if (lease && Number(lease.split("_")[0]) > Date.now()) return fail(409, "LESSON_CONFLICT");
        const stamp = String(Date.now() + 70000) + "_" + randomUUID();
        const lockColumn = "plan->>practiceLease";
        // Conditional claim before ordering tokens. An abandoned claim expires
        // after the function's deadline. A stale completion cannot win the commit.
        const claim = db
            .from("lessons")
            .update({ plan: asJson({ ...data, practiceLease: stamp }) })
            .eq("id", lessonId)
            .eq("session_id", session.id);
        const unlocked = lease ? claim.eq(lockColumn, lease) : claim.is(lockColumn, null);
        const rev = stateRevFilter(state.rev);
        const locked = await (
            rev.legacy ? unlocked.or(rev.value) : unlocked.eq(LESSON_REV_COLUMN, rev.value)
        ).select("id");
        if (locked.error) throw locked.error;
        if (!locked.data.length) return fail(409, "LESSON_CONFLICT");
        const put = (plan: unknown) =>
            db
                .from("lessons")
                .update({ plan: asJson(plan) })
                .eq("id", lessonId)
                .eq(lockColumn, stamp)
                .select("id");

        // Do not acknowledge a rejected move while the previous revision is
        // still locked or its message credit is awaiting a refund.
        let afterRelease: (() => void) | undefined;
        function reject(status: number, code: ErrorCode) {
            afterRelease = () => fail(status, code);
        }
        let reserved = false,
            committed = false;
        try {
            const message = turn.action.kind === "answer" ? turn.action.text : "";
            // Typed topic changes, translation and hint requests are also sent as
            // "answer" by the UI. Classify them at the engine boundary, not by role.
            const move: { kind: "answer" | "setup" | "help" | "finish" | "exercise" } = {
                kind: exercising ? "exercise" : isFinish(message) ? "finish" : "help",
            };
            const moderation = await services.readModeration(db, user);
            const left = services.cooldownSecondsLeft(moderation.cooldown_until);
            if (left > 0) {
                res.setHeader("Retry-After", String(left));
                return reject(429, "CHAT_COOLDOWN");
            }
            const verdict = classifyText(message, explain);
            const streak = nextInsultStreak(moderation.insult_streak, verdict);
            const pause = verdict.insult && streak >= INSULT_LIMIT;
            if (streak !== moderation.insult_streak || pause) {
                await services.writeModeration(db, user, {
                    insultStreak: pause ? 0 : streak,
                    cooldownUntil: pause
                        ? new Date(Date.now() + COOLDOWN_SECONDS * 1000).toISOString()
                        : null,
                });
            }
            if (pause) return reject(429, "CHAT_COOLDOWN");
            if (verdict.forbidden || verdict.insult) return reject(422, "BAD_REQUEST");
            let inputTokens = 0,
                outputTokens = 0;
            const signal = AbortSignal.timeout(42000);
            const startedAt = Date.now();
            let stage = "lesson";
            let category: string | undefined;
            let reason: string | undefined;
            const provider = classroomProvider(
                env.OPENROUTER_API_KEY ?? "",
                { tutor, level, ui, explain },
                signal,
                async (prompt, completion) => {
                    stage = "accounting";
                    inputTokens += prompt;
                    outputTokens += completion;
                    const recorded = await db.rpc("record_ai_tokens", {
                        p_user_id: user,
                        p_tokens: prompt + completion,
                    });
                    if (recorded.error) throw recorded.error;
                    stage = "contract";
                }
            );
            let quota = false;
            let availableTokens = 0;
            const lesson = await practiceLesson(
                "",
                {
                    ...provider,
                    autoCorrection,
                    rejected(error) {
                        stage = "validation";
                        category =
                            error instanceof Rejection
                                ? error.message
                                : error instanceof z.ZodError
                                  ? "schema"
                                  : error instanceof SyntaxError
                                    ? "json"
                                    : "unknown";
                        if (error instanceof Rejection) reason = error.code;
                        if (error instanceof z.ZodError) {
                            const issue = error.issues[0];
                            const field = issue?.path[0];
                            const key =
                                typeof field === "string" &&
                                ["speech", "assessment", "boards", "action", "v"].includes(field)
                                    ? field
                                    : "root";
                            reason = key + "." + (issue?.code ?? "invalid");
                        }
                    },
                    async generate(args) {
                        const { command } = args.request;
                        const { hint } = args.prepared;
                        move.kind =
                            command.kind === "topic"
                                ? "setup"
                                : command.kind === "answer" &&
                                    hint.practice &&
                                    !hint.preferenceOnly &&
                                    !hint.help
                                  ? "answer"
                                  : "help";
                        category = reason = undefined;
                        stage = "configuration";
                        if (!env.OPENROUTER_API_KEY || res.destroyed)
                            throw Error("PRACTICE_UNAVAILABLE");
                        if (!reserved) {
                            stage = "reservation";
                            const [tokens, limits] = await Promise.all([
                                services.readMonthTokens(db, user),
                                services.readEntitlementLimits(db, user),
                            ]);
                            availableTokens = limits.monthlyBudget - tokens;
                            if (availableTokens <= 0) {
                                quota = true;
                                throw Error("QUOTA");
                            }
                            const result = await db.rpc("reserve_message", { p_user_id: user });
                            if (result.error) {
                                quota = services.isQuotaExhausted(result.error);
                                throw result.error;
                            }
                            reserved = true;
                        }
                        if (inputTokens + outputTokens >= availableTokens) {
                            quota = true;
                            throw Error("QUOTA");
                        }
                        stage = "transport";
                        const result = await provider.generate(args);
                        stage = "engine";
                        return result;
                    },
                },
                course,
                "lesson"
            );
            if (saved) lesson.restore(saved.checkpoint);
            let view: View;
            try {
                try {
                    view = await lesson.act(turn.action);
                } catch (error) {
                    // One bounded retry only for a metered, semantically invalid move.
                    // Never repeat transport errors, timeouts or unknown charges.
                    if (
                        !(error instanceof Error) ||
                        error.message !== "GENERATION_REJECTED" ||
                        !lesson.checkpoint().retryCode ||
                        !inputTokens ||
                        lesson.calls() >= 25 ||
                        signal.aborted ||
                        res.destroyed
                    )
                        throw error;
                    view = await lesson.act(turn.action);
                }
            } catch (error) {
                if (error instanceof ExerciseConflict) return reject(409, "LESSON_CONFLICT");
                if (quota) return reject(429, "RATE_LIMITED");
                const failure = error instanceof PracticeFailure ? error : undefined;
                const upstream = failure?.status;
                const failedAt = signal.aborted ? "timeout" : (failure?.stage ?? stage);
                // Only local enums, bounded counts and the correlation header.
                // Never include exception messages, user IDs, prompts or replies.
                console.warn(
                    JSON.stringify({
                        msg: "practice.failed",
                        requestId: res.getHeader("x-request-id"),
                        mode: mode.data,
                        kind: move.kind,
                        stage: failedAt,
                        upstream,
                        category,
                        reason,
                        metered: inputTokens > 0,
                        durationMs: Date.now() - startedAt,
                    })
                );
                if (upstream === 429 && !inputTokens) return reject(503, "PRACTICE_BUSY");
                if (
                    failedAt === "timeout" ||
                    failedAt === "transport" ||
                    (upstream && upstream >= 500)
                )
                    return reject(503, "PRACTICE_UNCONFIRMED");
                return reject(503, "PRACTICE_SERVICE");
            }
            if (!view.practice?.accepted) {
                afterRelease = () =>
                    res.json({ ...packet(view), id: lessonId, revision: state.rev });
                return;
            }
            const additions: Line[] = exercising
                ? []
                : [
                      ...(message && move.kind !== "finish"
                          ? [{ author: "you" as const, text: message }]
                          : []),
                      { author: tutor, text: view.result.speech },
                  ];
            const transcript = [
                ...(saved?.transcript ?? [{ author: tutor, text: lesson.initial.result.speech }]),
                ...additions,
            ];
            const checkpoint = lesson.checkpoint();
            const closed = checkpoint.state.phase === "Closed";
            const nextState = {
                ...state,
                rev: state.rev + 1,
                closed,
                wrap_offer: false,
                turn_index: exercising ? state.turn_index : Math.min(200, state.turn_index + 1),
                turns_left: closed ? 0 : Math.max(0, 25 - lesson.calls()),
            };
            const updatedAt = new Date().toISOString();
            const answers = [...(saved?.activity?.answers ?? [])];
            if (move.kind === "answer" && message.trim() && lesson.checked())
                answers.push({ rev: nextState.rev, at: updatedAt });
            const activity = { updatedAt, answers, ...(closed ? { completedAt: updatedAt } : {}) };
            const next: Saved = { version: 1, course, checkpoint, view, transcript, activity };
            let stored;
            try {
                stored = storePractice(document.plan, nextState, next);
            } catch (error) {
                if (!(error instanceof PracticeStorageLimit)) throw error;
                console.warn(
                    JSON.stringify({
                        msg: "practice.failed",
                        requestId: res.getHeader("x-request-id"),
                        stage: "storage",
                        mode: mode.data,
                        metered: inputTokens > 0,
                    })
                );
                return reject(503, "PRACTICE_SERVICE");
            }
            const result = await put(stored);
            if (result.error) throw result.error;
            if (!result.data.length) return reject(409, "LESSON_CONFLICT");
            committed = true;

            // The transcript is already durable. Mirror it for existing history and
            // reporting readers without ever charging for a second model response.
            const mirrored =
                additions.length &&
                (await db.from("messages").insert(
                    additions.map((line) => ({
                        lesson_id: lessonId,
                        role: line.author === "you" ? "user" : "assistant",
                        content: line.text,
                        payload: asJson({
                            engine: "practice-v2",
                            rev: nextState.rev,
                            kind: move.kind,
                            tutorId: tutor,
                            ...(line.author === "you"
                                ? {}
                                : {
                                      usage: {
                                          promptTokens: inputTokens,
                                          completionTokens: outputTokens,
                                          model: provider.model ?? "z-ai/glm-4.7",
                                      },
                                  }),
                        }),
                    }))
                ));
            if (mirrored && mirrored.error) console.warn("Practice transcript mirror failed");
            res.json({
                ...packet(view, activity),
                id: lessonId,
                revision: nextState.rev,
                move: move.kind,
            });
        } finally {
            if (!committed) {
                try {
                    const released = await put(data);
                    if (released.error) console.warn("Practice claim release failed");
                } finally {
                    if (reserved) await services.releaseMessage(db, user);
                }
                afterRelease?.();
            }
        }
    };
}
