import { z } from "zod";
import { Meter } from "./internal.ts";
import {
    checkCommit,
    Lesson,
    Pending,
    Saved,
    type Key,
    type Repository,
    type Transaction,
} from "./repository.ts";

// Minimal structural subset of pg.Pool. Connections must not be shared across transactions.
export interface Pool {
    connect(): Promise<{
        query(
            sql: string,
            params?: unknown[]
        ): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
        release(discard?: boolean): void;
    }>;
}
type Client = Awaited<ReturnType<Pool["connect"]>>;
async function load(db: Client, key: Key, lock: boolean) {
    // At READ COMMITTED a waiting FOR UPDATE can see the new parent but a stale join.
    // Read the attempt in a new statement after acquiring the parent lock.
    if (lock) {
        const result = await db.query(
            "select id from learning_v2.lessons where id=$1 and user_id=$2 for update",
            [key.session, key.owner]
        );
        if (result.rowCount !== 1) throw new Error("SESSION_NOT_FOUND");
    }
    const {
        rows: [row],
    } = await db.query(
        "select l.revision,l.current_lesson,l.pending,a.dispatched from learning_v2.lessons l left join learning_v2.attempts a on a.session_id=l.id and a.token=(l.pending->>'token')::uuid where l.id=$1 and l.user_id=$2",
        [key.session, key.owner]
    );
    if (!row) throw new Error("SESSION_NOT_FOUND");
    const current = Lesson.parse(row.current_lesson);
    if (current.revision !== Number(row.revision)) throw new Error("INVALID_RECORD");
    const pending = Pending.nullable().parse(row.pending);
    if (pending && row.dispatched == null) throw new Error("INVALID_RECORD");
    return { current, pending, dispatched: row.dispatched === true };
}
async function receipt(db: Client, key: Key, id: string, current: Lesson) {
    const {
        rows: [row],
    } = await db.query(
        "select r.*,a.meter from learning_v2.receipts r left join learning_v2.attempts a using(session_id,token) where r.session_id=$1 and r.command_id=$2",
        [key.session, id]
    );
    if (!row) return;
    const count = z.int().min(0).max(current.state.evidence.length).parse(row.evidence_count);
    const lesson = Lesson.parse(row.snapshot);
    // Evidence is append-only. A historical receipt needs only the length of its prefix.
    lesson.state.evidence = current.state.evidence.slice(0, count);
    return Saved.parse({
        request: row.request,
        lesson,
        quota: Number(!!row.token),
        userQuota: row.user_quota,
        outcome: row.outcome,
        provider: row.token ? { token: row.token, meter: row.meter } : null,
    });
}
export function postgres(pool: Pool): Repository<true> {
    async function run<T>(identity: Key, work: (db: Client, key: Key) => Promise<T>) {
        const key = {
            owner: z.uuid().parse(identity.owner),
            session: z.uuid().parse(identity.session),
        };
        const db = await pool.connect();
        let discard = false;
        try {
            await db.query("begin isolation level read committed");
            await db.query("set local role blobus_learning_v2");
            await db.query("select set_config('blobus.owner',$1,true)", [key.owner]);
            const result = await work(db, key);
            await db.query("commit");
            return result;
        } catch (error) {
            try {
                await db.query("rollback");
            } catch {
                discard = true;
            }
            throw error;
        } finally {
            db.release(discard);
        }
    }
    return {
        create(identity, initial) {
            return run(identity, async (db, key) => {
                await db.query(
                    "insert into learning_v2.lessons(id,user_id,revision,current_lesson) values($1,$2,0,$3)",
                    [key.session, key.owner, Lesson.parse(initial)]
                );
            });
        },
        read(identity) {
            return run(identity, (db, key) => load(db, key, false));
        },
        atomic<T>(identity: Key, operation: (tx: Transaction) => T, id: string) {
            return run(identity, async (db, key) => {
                const record = await load(db, key, true);
                const prior = await receipt(db, key, id, record.current);
                const {
                    rows: [time],
                } = await db.query(
                    "select floor(extract(epoch from clock_timestamp())*1000)::bigint as ms"
                );
                const writes: Array<() => Promise<void>> = [];
                function write(sql: string, values: unknown[], optional = false) {
                    writes.push(async () => {
                        const result = await db.query(sql, values);
                        if (!optional && result.rowCount !== 1)
                            throw new Error("REVISION_CONFLICT");
                    });
                }
                const where =
                    " where id=$1 and user_id=$2 and revision=$3 and (pending->>'token') is not distinct from $4::text";
                const args = [
                    key.session,
                    key.owner,
                    record.current.revision,
                    record.pending?.token ?? null,
                ];
                const result = operation({
                    ...record,
                    clock: Number(time.ms),
                    receipt(command) {
                        if (command !== id) throw new Error("COMMAND_CONFLICT");
                        return prior;
                    },
                    dispatch(token) {
                        if (record.pending?.token !== token) throw new Error("ATTEMPT_EXPIRED");
                        write(
                            "update learning_v2.attempts set dispatched=true where session_id=$1 and token=$2 and not dispatched",
                            [key.session, token]
                        );
                    },
                    report(token, meter) {
                        write(
                            "update learning_v2.attempts set meter=$3 where session_id=$1 and token=$2 and meter is null",
                            [key.session, token, Meter.parse(meter)],
                            true
                        );
                    },
                    acknowledge(command) {
                        if (command !== id) throw new Error("COMMAND_CONFLICT");
                        write(
                            "update learning_v2.receipts set user_quota=1 where session_id=$1 and command_id=$2 and outcome='applied' and token is not null and user_quota=0",
                            [key.session, id]
                        );
                    },
                    reserve(value) {
                        const pending = Pending.parse(value);
                        if (
                            pending.request.id !== id ||
                            (record.pending && record.pending.token !== pending.token)
                        )
                            throw new Error("COMMAND_CONFLICT");
                        if (!record.pending)
                            write(
                                "insert into learning_v2.attempts(session_id,token) values($1,$2)",
                                [key.session, pending.token]
                            );
                        const live = pending.prepared
                            ? " and (pending->>'expires')::bigint > extract(epoch from clock_timestamp())*1000"
                            : "";
                        write("update learning_v2.lessons set pending=$5" + where + live, [
                            ...args,
                            pending,
                        ]);
                    },
                    commit(value) {
                        const saved = checkCommit(record, value);
                        if (saved.request.id !== id) throw new Error("COMMAND_CONFLICT");
                        const lesson = saved.lesson;
                        write(
                            "update learning_v2.lessons set pending=null,revision=$5,current_lesson=$6" +
                                where,
                            [...args, lesson.revision, lesson]
                        );
                        const compact = { ...lesson, state: { ...lesson.state, evidence: [] } };
                        write(
                            "insert into learning_v2.receipts(session_id,command_id,request,snapshot,evidence_count,token,outcome) values($1,$2,$3,$4,$5,$6,$7)",
                            [
                                key.session,
                                id,
                                saved.request,
                                compact,
                                lesson.state.evidence.length,
                                saved.provider?.token ?? null,
                                saved.outcome,
                            ]
                        );
                    },
                });
                if (result instanceof Promise) throw new Error("ASYNC_TRANSACTION");
                for (const write of writes) await write();
                return result;
            });
        },
    };
}
