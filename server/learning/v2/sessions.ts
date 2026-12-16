import { randomUUID } from "node:crypto";
import { z } from "zod";
import { planTurn, resolveTurn, setup, type Plan } from "./engine.ts";
import { Meter, type Model, type Prompt } from "./internal.ts";
import {
    Lesson,
    Request,
    type IO,
    type Key,
    type Pending,
    type Repository,
    type Transaction,
} from "./repository.ts";
import { speaking } from "./speaking.ts";

type Provider = (
    prompt: Prompt,
    signal: AbortSignal
) => ReturnType<Model> | Promise<ReturnType<Model>>;
function snapshot(session: string, lesson: Lesson) {
    const { state, result, revision, goal, examples, pendingRetry } = lesson;
    return structuredClone({
        session,
        revision,
        result,
        goal,
        examples,
        pendingRetry,
        topic: state.topic,
        previousQuestion: state.previousSpeech,
        last: state.last,
        turn: state.last?.id ?? 0,
        review: state.review,
        remaining: state.remaining,
        finalReserve: state.finalReserve,
        reason: state.reason,
    });
}
function advance(current: Lesson, request: Request, step: ReturnType<typeof resolveTurn>): Lesson {
    if (current.state.phase === "Closed") return current;
    const { state, result } = step;
    const examples = request.command.kind === "topic" ? [] : [...current.examples];
    let pendingRetry = request.command.kind === "help" ? current.pendingRetry : null;
    for (const board of result.stage.boards) {
        if (board.kind === "ComparisonBoard") examples.push(board.left, board.right);
        if (board.kind === "RetryBoard") pendingRetry = board.taskId;
    }
    return Lesson.parse({
        ...current,
        state,
        result,
        revision: current.revision + 1,
        examples: examples.slice(-8),
        pendingRetry,
    });
}
function commit(tx: Transaction, request: Request, lesson: Lesson, attempt: Pending | null) {
    tx.commit({
        request,
        lesson,
        outcome: attempt ? (attempt.outcome ?? "unknown") : "applied",
        userQuota: 0,
        quota: lesson.state.usage.requests - tx.current.state.usage.requests,
        provider: attempt ? { token: attempt.token, meter: attempt.meter } : null,
    });
    return lesson;
}
function match(a: Request, b: Request) {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error("COMMAND_CONFLICT");
}
type Work = { plan: Plan; prompt: Prompt; token: string; current: Lesson };

// owner comes exclusively from a trusted server principal, never from the wire request.
const Timing = z
    .strictObject({
        timeoutMs: z.int().positive().max(2147483647).default(20000),
        leaseMs: z.int().positive().default(30000),
        redeliveryMs: z.int().positive().default(1000),
    })
    .refine((t) => t.timeoutMs < t.leaseMs);
export class BeforeSendError extends Error {}
function mapIO<A extends boolean, T, U>(value: IO<A, T>, fn: (input: T) => U) {
    return (value instanceof Promise ? value.then(fn) : fn(value as T)) as IO<A, U>;
}
export function sessions<A extends boolean>(
    repo: Repository<A>,
    provider: Provider,
    now = Date.now,
    options: z.input<typeof Timing> = {}
) {
    const timing = Timing.parse(options);
    function atomic<T>(key: Key, id: string, operation: (tx: Transaction) => T) {
        const storage: Repository | Repository<true> = repo as Repository | Repository<true>;
        return storage.atomic(key, operation, id);
    }
    function create(owner: string, requests: number, reserve = 1) {
        const session = randomUUID();
        const state = setup(requests, reserve);
        const initial = Lesson.parse({
            state,
            revision: 0,
            goal: speaking().goal,
            examples: [],
            pendingRetry: null,
            result: {
                v: 2,
                mode: state.mode,
                phase: state.phase,
                speech: state.previousSpeech,
                feedback: null,
                stage: { v: 2, boards: [] },
            },
        });
        return mapIO<A, void, ReturnType<typeof snapshot>>(
            repo.create({ owner: z.uuid().parse(owner), session }, initial),
            () => snapshot(session, initial)
        );
    }
    function restore(key: Key) {
        return mapIO(repo.read(key), ({ current, pending, dispatched }) => ({
            ...snapshot(key.session, current),
            pending: pending?.request ?? null,
            ...(pending
                ? {
                      operation: {
                          status: pending.prepared
                              ? "prepared"
                              : !dispatched
                                ? "accepted"
                                : now() >= pending.expires
                                  ? "unknown"
                                  : "processing",
                          expires: pending.expires,
                          retryAfterMs: pending.prepared
                              ? 0
                              : Math.min(timing.redeliveryMs, Math.max(0, pending.expires - now())),
                      },
                  }
                : {}),
        }));
    }
    // Only the trusted delivery layer calls this after confirming delivery.
    async function acknowledge(key: Key, commandId: string) {
        const id = z.uuid().parse(commandId).toLowerCase();
        await atomic(key, id, (tx) => {
            const saved = tx.receipt(id);
            if (!saved) throw new Error("COMMAND_NOT_FOUND");
            if (saved.outcome === "applied" && saved.quota && !saved.userQuota) tx.acknowledge(id);
        });
    }
    async function submit(identity: Key, input: unknown) {
        const key = { ...identity };
        const request = Request.parse(input);
        const intent = atomic<Lesson | Work>(key, request.id, (tx) => {
            const saved = tx.receipt(request.id);
            if (saved) {
                match(saved.request, request);
                return saved.lesson;
            }
            const { pending, current } = tx;
            if (pending) {
                if (pending.request.id !== request.id) throw new Error("SESSION_BUSY");
                match(pending.request, request);
                if (pending.prepared) return commit(tx, request, pending.prepared, pending);
                if ((tx.clock ?? now()) < pending.expires) throw new Error("IN_PROGRESS");
            }
            if (
                request.revision !== current.revision &&
                !(
                    current.state.phase === "Closed" &&
                    request.command.kind === "finish" &&
                    request.revision < current.revision
                )
            )
                throw new Error("REVISION_CONFLICT");
            const plan = planTurn(current.state, request.command);
            const first = plan.next();
            if (first.done)
                return commit(tx, request, advance(current, request, first.value), null);
            if (pending) {
                // Expired attempt: provider outcome unknown. Never request another generation.
                return commit(tx, request, advance(current, request, resolveTurn(plan, null)), {
                    ...pending,
                    outcome: tx.dispatched ? "unknown" : "technical_error",
                });
            }
            const token = randomUUID();
            tx.reserve({
                request,
                token,
                expires: (tx.clock ?? now()) + timing.leaseMs,
                prepared: null,
                meter: null,
            });
            return { plan, prompt: first.value, token, current };
        });
        const start = intent instanceof Promise ? await intent : intent;
        if (!("plan" in start)) return snapshot(key.session, start);
        const dispatch = atomic(key, request.id, (tx) => {
            if (
                tx.pending?.token !== start.token ||
                tx.dispatched ||
                (tx.clock ?? now()) >= tx.pending.expires
            )
                throw new Error("ATTEMPT_EXPIRED");
            tx.dispatch(start.token);
        });
        if (dispatch instanceof Promise) await dispatch;

        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let response: ReturnType<Model> | null = null;
        let failed: Pending["outcome"] = "unknown";
        const deadline = now() + timing.timeoutMs;
        try {
            const timeout = new Promise<null>((resolve) => {
                timer = setTimeout(() => {
                    resolve(null);
                    controller.abort();
                }, timing.timeoutMs);
            });
            const call = Promise.resolve(
                provider(structuredClone(start.prompt), controller.signal)
            );
            response = await Promise.race([call, timeout]);
            if (!response) {
                // Expired network calls can only refine metering.
                void call
                    .then(async (late) => {
                        const meter = Meter.safeParse(late?.meter);
                        if (meter.success)
                            await atomic(key, request.id, (tx) =>
                                tx.report(start.token, meter.data)
                            );
                    })
                    .catch(() => {
                        /* unknown remains unknown */
                    });
            }
        } catch (error) {
            if (error instanceof BeforeSendError) failed = "technical_error";
        } finally {
            clearTimeout(timer);
        }
        const meter = Meter.safeParse(response?.meter);
        if (now() >= deadline) response = null;
        const step = resolveTurn(start.plan, response);
        const prepared = advance(start.current, request, step);
        const accepted = await atomic(key, request.id, (tx) => {
            if (meter.success) tx.report(start.token, meter.data);
            if (tx.pending?.token !== start.token || (tx.clock ?? now()) >= tx.pending.expires)
                return false;
            tx.reserve({
                ...tx.pending,
                prepared,
                meter: meter.success ? meter.data : null,
                outcome: step.accepted ? "applied" : response ? "technical_error" : failed,
            });
            return true;
        });
        if (!accepted) throw new Error("ATTEMPT_EXPIRED");
        const saved = await atomic(key, request.id, (tx) => {
            const prior = tx.receipt(request.id);
            if (prior) return prior.lesson;
            if (tx.pending?.token !== start.token || !tx.pending.prepared)
                throw new Error("ATTEMPT_EXPIRED");
            return commit(tx, request, tx.pending.prepared, tx.pending);
        });
        return snapshot(key.session, saved);
    }
    return { create, restore, submit, acknowledge };
}
