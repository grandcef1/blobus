import { DatabaseSync } from "node:sqlite";
import {
    checkCommit,
    Lesson,
    Pending,
    Saved,
    type Key,
    type Receipt,
    type Repository,
    type Transaction,
} from "./repository.ts";
import { Meter } from "./internal.ts";
function decode(value: unknown): unknown {
    if (typeof value !== "string") throw new Error("INVALID_RECORD");
    return JSON.parse(value);
}

// Synthetic fixtures only. A single database connection belongs to this adapter.
export function sqlite(db: DatabaseSync): Repository {
    db.exec(`PRAGMA busy_timeout=3000;
        PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS lessons(
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, revision INTEGER NOT NULL,
            current TEXT NOT NULL, pending TEXT);
        CREATE TABLE IF NOT EXISTS attempts(
            session TEXT REFERENCES lessons(id), token TEXT PRIMARY KEY, meter TEXT, dispatched INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS receipts(
            session TEXT REFERENCES lessons(id), id TEXT NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY(session,id));`);
    // Old synthetic files do not distinguish dispatch. Treat those attempts as uncertain.
    if (
        !db
            .prepare("PRAGMA table_info(attempts)")
            .all()
            .some((column) => column.name === "dispatched")
    )
        db.exec("ALTER TABLE attempts ADD COLUMN dispatched INTEGER DEFAULT 1");
    function read({ session, owner }: Key) {
        const row = db
            .prepare(
                "SELECT lessons.*, COALESCE((SELECT dispatched FROM attempts WHERE token=json_extract(pending,'$.token')),0) AS sent FROM lessons WHERE id=? AND owner=?"
            )
            .get(session, owner);
        if (!row) throw new Error("SESSION_NOT_FOUND");
        const current = Lesson.parse(decode(row.current));
        if (current.revision !== row.revision) throw new Error("INVALID_RECORD");
        return {
            current,
            dispatched: Boolean(row.sent),
            pending: row.pending === null ? null : Pending.parse(decode(row.pending)),
        };
    }
    return {
        create({ session, owner }, initial) {
            db.prepare("INSERT INTO lessons VALUES(?,?,0,?,NULL)").run(
                session,
                owner,
                JSON.stringify(Lesson.parse(initial))
            );
        },
        read,
        atomic<T>(key: Key, operation: (tx: Transaction) => T) {
            db.exec("BEGIN IMMEDIATE");
            try {
                const record = read(key);
                const where = [key.session, key.owner, record.current.revision];
                function update(fields: string, ...values: (string | number)[]) {
                    const result = db
                        .prepare(
                            "UPDATE lessons SET " +
                                fields +
                                " WHERE id=? AND owner=? AND revision=?"
                        )
                        .run(...values, ...where);
                    if (result.changes !== 1) throw new Error("REVISION_CONFLICT");
                }
                const result = operation({
                    ...record,
                    receipt(id): Receipt | undefined {
                        const row = db
                            .prepare("SELECT data FROM receipts WHERE session=? AND id=?")
                            .get(key.session, id);
                        return row ? Saved.parse(decode(row.data)) : undefined;
                    },
                    dispatch(token) {
                        if (record.pending?.token !== token || record.dispatched)
                            throw new Error("ATTEMPT_EXPIRED");
                        db.prepare(
                            "UPDATE attempts SET dispatched=1 WHERE session=? AND token=?"
                        ).run(key.session, token);
                    },
                    acknowledge(id) {
                        db.prepare(
                            "UPDATE receipts SET data=json_set(data,'$.userQuota',1) WHERE session=? AND id=? AND json_extract(data,'$.outcome')='applied' AND json_extract(data,'$.quota')=1 AND json_extract(data,'$.userQuota')=0"
                        ).run(key.session, id);
                    },
                    report(token, meter) {
                        db.prepare(
                            "UPDATE attempts SET meter=? WHERE session=? AND token=? AND meter IS NULL"
                        ).run(JSON.stringify(Meter.parse(meter)), key.session, token);
                    },
                    reserve(pending) {
                        if (!record.pending)
                            db.prepare(
                                "INSERT INTO attempts(session,token,meter,dispatched) VALUES(?,?,NULL,0)"
                            ).run(key.session, pending.token);
                        update("pending=?", JSON.stringify(Pending.parse(pending)));
                    },
                    commit(receipt) {
                        const saved = checkCommit(record, receipt);
                        update(
                            "pending=NULL,revision=?,current=?",
                            saved.lesson.revision,
                            JSON.stringify(saved.lesson)
                        );
                        db.prepare("INSERT INTO receipts VALUES(?,?,?)").run(
                            key.session,
                            saved.request.id,
                            JSON.stringify(saved)
                        );
                    },
                });
                if (result instanceof Promise) throw new Error("ASYNC_TRANSACTION");
                db.exec("COMMIT");
                return result;
            } catch (error) {
                db.exec("ROLLBACK");
                throw error;
            }
        },
    };
}
