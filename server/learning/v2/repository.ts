import { z } from "zod";
import { Command, Prose, Result } from "./public.ts";
import { Meter, State } from "./internal.ts";

export const Request = z.strictObject({
    id: z.uuid().toLowerCase(),
    revision: z.int().nonnegative(),
    command: Command.refine(
        (c) => c.kind !== "answer" || (!c.text.includes("\0") && !/[\uD800-\uDFFF]/u.test(c.text))
    ),
});
export type Request = z.infer<typeof Request>;
export const Lesson = z.strictObject({
    revision: z.int().nonnegative(),
    state: State,
    result: Result,
    goal: Prose,
    examples: z.array(Prose).max(8),
    pendingRetry: z.int().positive().nullable(),
});
export type Lesson = z.infer<typeof Lesson>;
export const Pending = z.strictObject({
    request: Request,
    token: z.uuid(),
    expires: z.int(),
    prepared: Lesson.nullable(),
    meter: Meter.nullable(),
    outcome: z.enum(["applied", "technical_error", "unknown"]).optional(),
});
export type Pending = z.infer<typeof Pending>;
export type Key = { owner: string; session: string };
export const Saved = z.strictObject({
    request: Request,
    lesson: Lesson,
    quota: z.int().min(0).max(1), // legacy technical units, never bill these
    outcome: z.enum(["applied", "technical_error", "unknown"]).default("unknown"),
    userQuota: z.int().min(0).max(1).default(0),
    provider: z.strictObject({ token: z.uuid(), meter: Meter.nullable() }).nullable(),
});
export type Receipt = z.infer<typeof Saved>;
export type RecordData = { current: Lesson; pending: Pending | null; dispatched: boolean };
export interface Transaction extends RecordData {
    receipt: (id: string) => Receipt | undefined;
    report: (token: string, meter: z.infer<typeof Meter>) => void;
    dispatch: (token: string) => void;
    acknowledge: (id: string) => void;
    reserve: (pending: Pending) => void;
    commit: (receipt: Receipt) => void;
    clock?: number;
}
export type IO<A extends boolean, T> = A extends true ? Promise<T> : T;
export interface Repository<A extends boolean = false> {
    create(key: Key, initial: Lesson): IO<A, void>;
    read(key: Key): IO<A, RecordData>;
    // One command per synchronous callback. Async drivers preload its receipt under lock.
    atomic<T>(
        key: Key,
        operation: (tx: Transaction) => T,
        ...ids: A extends true ? [string] : [string?]
    ): IO<A, T>;
}

// Validate the transition at the storage boundary, even for an erroneous internal caller.
export function checkCommit(record: RecordData, value: Receipt) {
    const saved = Saved.parse(value);
    const { current, pending } = record;
    const closed = current.state.phase === "Closed";
    if (closed) {
        if (
            saved.request.command.kind !== "finish" ||
            saved.request.revision > current.revision ||
            JSON.stringify(current) !== JSON.stringify(saved.lesson)
        )
            throw new Error("LESSON_CLOSED");
    } else if (
        saved.request.revision !== current.revision ||
        saved.lesson.revision !== current.revision + 1
    ) {
        throw new Error("REVISION_CONFLICT");
    }
    if (
        saved.provider?.token !== pending?.token ||
        (pending && JSON.stringify(saved.request) !== JSON.stringify(pending.request))
    )
        throw new Error("COMMAND_CONFLICT");
    if (saved.userQuota !== 0 || saved.quota !== Number(!!pending))
        throw new Error("INVALID_QUOTA");
    return saved;
}
