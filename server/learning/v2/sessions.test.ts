import { afterEach, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { sessions } from "./sessions.ts";
import { sqlite } from "./sqlite.ts";
import { scripted, opening, good, minor, correction, explain, retry } from "./test-model.ts";
import { turn, setup } from "./engine.ts";
import type { Model } from "./internal.ts";

const topic = { v: 2, kind: "topic", topic: "Travel" };
const answer = { v: 2, kind: "answer", text: "I arrive yesterday." };
const help = { v: 2, kind: "help", request: "translate" };
const finish = { v: 2, kind: "finish" };
const request = (revision: number, command: unknown) => ({ revision, command, id: randomUUID() });
const files: string[] = [];
const connections = new Set<DatabaseSync>();
afterEach(() => {
    for (const db of connections) db.close();
    connections.clear();
    for (const dir of files.splice(0)) rmSync(dir, { recursive: true });
});
function fixture(steps: unknown[], budget = 5, reserve = 1) {
    const dir = mkdtempSync(join(tmpdir(), "blobus-v2-"));
    files.push(dir);
    const script = scripted(...steps);
    let time = 0;
    function open(provider: Parameters<typeof sessions>[1] = script.model) {
        const db = new DatabaseSync(join(dir, "test.db"));
        connections.add(db);
        const repo = sqlite(db);
        return {
            db,
            repo,
            ...sessions(repo, provider, () => time),
            stop() {
                db.close();
                connections.delete(db);
            },
        };
    }
    const a = open();
    const owner = randomUUID();
    const { session } = a.create(owner, budget, reserve);
    const key = { owner, session };
    return {
        ...a,
        path: join(dir, "test.db"),
        key,
        open,
        ...script,
        expire() {
            time = 30001;
        },
        begin: () => a.submit(key, request(0, topic)),
    };
}

it("unit: protects last ordinary request even without reserve", () => {
    const { model, calls } = scripted(opening, good);
    const a = turn(setup(2, 0), topic, model);
    const b = turn(a.state, help, model);
    expect(b.state).toEqual(a.state);
    expect(calls).toHaveLength(1);
    expect(turn(b.state, answer, model).result.phase).toBe("Closed");
});
it("unit: stores independent rubric dimensions and allows immediate correction on demand", () => {
    const rubric = {
        relevant: "yes",
        understandable: "yes",
        grammarCorrect: "no",
        vocabularyCorrect: "yes",
        levelAppropriate: "unknown",
        independent: "unknown",
        needsClarification: "no",
    };
    const { model } = scripted(opening, { ...minor, assessment: { ...minor.assessment, rubric } });
    const b = turn(turn(setup(5), topic, model).state, { ...answer, immediate: true }, model);
    expect(b.result.stage.boards).toEqual([correction]);
    expect(b.state.evidence[0].rubric).toEqual(rubric);
});
it("integration: lost delivery acknowledgement, restart, exact historical replay and single debit", async () => {
    const f = fixture([opening, minor, explain]);
    await f.begin();
    const cmd = request(1, answer);
    const first = await f.submit(f.key, cmd);
    expect(first).toMatchObject({
        revision: 2,
        turn: 1,
        last: { text: answer.text },
        review: [correction],
        remaining: 3,
    });
    await f.submit(f.key, request(2, help));
    f.stop();
    const next = f.open();
    const active = next.restore(f.key);
    expect(active).toMatchObject({
        revision: 3,
        turn: 1,
        result: { phase: "Active", speech: explain.speech, stage: { boards: explain.boards } },
        previousQuestion: good.speech,
        review: [correction],
        remaining: 2,
        last: first.last,
    });
    expect(await next.submit(f.key, cmd)).toEqual(first);
    expect(next.restore(f.key)).toEqual(active);
    expect(next.repo.read(f.key).current.state.evidence).toHaveLength(1);
    expect(next.repo.atomic(f.key, (t) => t.receipt(cmd.id))).toMatchObject({
        quota: 1,
        provider: { meter: { inputTokens: 12 } },
    });
    expect(f.calls).toHaveLength(3);
    await expect(next.submit(f.key, { ...cmd, command: finish })).rejects.toThrow(
        "COMMAND_CONFLICT"
    );
});
it("integration: two connections contend while provider is outside transaction", async () => {
    const f = fixture([opening, good, good]);
    await f.begin();
    const other = f.open();
    const cmd = request(1, answer);
    const second = request(1, { ...answer, text: "At noon." });
    const first = f.submit(f.key, cmd);
    expect(f.db.isTransaction).toBe(false);
    await expect(other.submit(f.key, second)).rejects.toThrow("SESSION_BUSY");
    await first;
    await expect(other.submit(f.key, second)).rejects.toThrow("REVISION_CONFLICT");
    expect(f.calls).toHaveLength(2);
    expect(other.restore(f.key).last?.text).toBe(answer.text);
    expect((await other.submit(f.key, { ...second, revision: 2 })).turn).toBe(2);
});
it("integration: rollback after state update, prepared result survives restart", async () => {
    const f = fixture([opening, good]);
    const before = await f.begin();
    const cmd = request(1, answer);
    f.db.exec(
        "CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'disk failure'); END"
    );
    await expect(f.submit(f.key, cmd)).rejects.toThrow("disk failure");
    expect(f.restore(f.key)).toMatchObject({ ...before, pending: { id: cmd.id } });
    expect(f.repo.atomic(f.key, (t) => t.receipt(cmd.id))).toBeUndefined();
    f.stop();
    const b = f.open();
    expect(await b.submit(f.key, b.restore(f.key).pending)).toMatchObject({
        turn: 1,
        last: { feedback: { checked: true } },
        remaining: 3,
    });
    expect(f.calls).toHaveLength(2);
});
it("integration: crash after response before checkpoint, unknown cost, deterministic recovery", async () => {
    const f = fixture([opening, good], 1);
    await f.begin();
    const cmd = request(1, answer);
    f.db.exec(
        "CREATE TEMP TRIGGER fail BEFORE UPDATE ON lessons WHEN OLD.pending IS NOT NULL BEGIN SELECT RAISE(ABORT,'checkpoint'); END"
    );
    await expect(f.submit(f.key, cmd)).rejects.toThrow("checkpoint");
    f.stop();
    const b = f.open();
    await expect(b.submit(f.key, cmd)).rejects.toThrow("IN_PROGRESS");
    f.expire();
    const final = await b.submit(f.key, cmd);
    expect(final).toMatchObject({
        reason: "limit",
        last: { text: answer.text, feedback: { checked: false } },
        finalReserve: 0,
    });
    expect(b.repo.atomic(f.key, (t) => t.receipt(cmd.id))).toMatchObject({
        quota: 1,
        provider: { meter: null },
    });
    expect(b.repo.read(f.key).current.state.evidence).toEqual([]);
    expect(f.calls).toHaveLength(2);
});
it("integration: expired worker cannot overwrite recovery", async () => {
    const f = fixture([opening, good]);
    await f.begin();
    let release!: (r: ReturnType<Model>) => void;
    const slow = f.open(
        () =>
            new Promise((resolve) => {
                release = resolve;
            })
    );
    const cmd = request(1, answer);
    const running = slow.submit(f.key, cmd);
    f.expire();
    const result = await f.submit(f.key, cmd);
    release({
        raw: JSON.stringify(good),
        meter: { inputTokens: 1, outputTokens: 1, estimatedUsd: 0.01 },
    });
    await expect(running).rejects.toThrow("ATTEMPT_EXPIRED");
    expect(
        f.db
            .prepare(
                "SELECT count(*) AS n FROM attempts WHERE json_extract(meter, '$.estimatedUsd')=0.01"
            )
            .get()?.n
    ).toBe(1);
    expect(f.restore(f.key)).toEqual({ ...result, pending: null });
});
it("integration: denies foreign read, update and replay, rejects client authority", async () => {
    const f = fixture([opening]);
    const cmd = request(0, topic);
    await f.submit(f.key, cmd);
    const other = { ...f.key, owner: randomUUID() };
    expect(() => f.restore(other)).toThrow("SESSION_NOT_FOUND");
    for (const item of [cmd, request(1, finish)])
        await expect(f.submit(other, item)).rejects.toThrow("SESSION_NOT_FOUND");
    for (const field of ["owner", "quota", "progress", "remaining"])
        await expect(f.submit(f.key, { ...request(1, finish), [field]: 1 })).rejects.toThrow();
    await expect(f.submit(f.key, request(12, finish))).rejects.toThrow("REVISION_CONFLICT");
    expect(f.restore(f.key).revision).toBe(1);
});
it.each([good, new Error("timeout")])(
    "synthetic: reserve, final feedback, closed replay and late answer %#",
    async (step) => {
        const f = fixture([opening, step], 1);
        expect((await f.begin()).result.phase).toBe("Closing");
        expect((await f.submit(f.key, request(1, help))).finalReserve).toBe(1);
        const final = await f.submit(f.key, request(2, answer));
        expect(final).toMatchObject({
            result: { phase: "Closed", feedback: { checked: step === good } },
            last: { text: answer.text },
            reason: "limit",
        });
        const b = f.open();
        expect(b.restore(f.key)).toEqual({ ...final, pending: null });
        for (const rev of [2, 3])
            expect(await b.submit(f.key, request(rev, finish))).toEqual(final);
        await expect(b.submit(f.key, request(3, answer))).rejects.toThrow("LESSON_CLOSED");
        expect(f.calls).toHaveLength(2);
    }
);
it("synthetic: comparison, retry and help retain context until next answer", async () => {
    const board = { kind: "ComparisonBoard", left: "I arrive", right: "I arrived" };
    const f = fixture([
        { ...opening, boards: [board] },
        {
            ...minor,
            assessment: { ...minor.assessment, verdict: "blocking" },
            boards: [correction, retry],
        },
        explain,
        good,
    ]);
    await f.begin();
    await f.submit(f.key, request(1, answer));
    await f.submit(f.key, request(2, help));
    const b = f.open();
    expect(b.restore(f.key)).toMatchObject({
        topic: "Travel",
        goal: expect.stringContaining("conversation"),
        examples: [board.left, board.right],
        previousQuestion: minor.speech,
        pendingRetry: 1,
        last: { text: answer.text },
    });
    expect((await b.submit(f.key, request(3, answer))).pendingRetry).toBeNull();
});
it("integration: raw model output never enters storage", async () => {
    const f = fixture([opening, { ...good, secret: "rawMarker" }]);
    await f.begin();
    await f.submit(f.key, request(1, answer));
    for (const table of ["lessons", "receipts"])
        expect(JSON.stringify(f.db.prepare("SELECT * FROM " + table).all())).not.toContain(
            "rawMarker"
        );
});

it("integration: separate Node process reopens the lesson and replays without provider", async () => {
    const f = fixture([opening, good]);
    await f.begin();
    const cmd = request(1, answer);
    const expected = await f.submit(f.key, cmd);
    f.stop();
    const output = execFileSync(
        process.execPath,
        [
            "--input-type=module",
            "-e",
            `
        import { DatabaseSync } from "node:sqlite";
        import { sqlite } from "./server/learning/v2/sqlite.ts";
        import { sessions } from "./server/learning/v2/sessions.ts";
        const db=new DatabaseSync(process.argv[1]);
        const key=JSON.parse(process.argv[2]);
        const service=sessions(sqlite(db),()=>process.exit(2));
        const active=service.restore(key);
        const replay=await service.submit(key,JSON.parse(process.argv[3]));
        db.close();
        process.stdout.write(JSON.stringify({active,replay}));
    `,
            f.path,
            JSON.stringify(f.key),
            JSON.stringify(cmd),
        ],
        { encoding: "utf8" }
    );
    expect(JSON.parse(output)).toEqual({
        active: { ...expected, pending: null },
        replay: expected,
    });
});
it("integration: simultaneous exits have one final revision", async () => {
    const f = fixture([opening]);
    await f.begin();
    const b = f.open();
    const [a, c] = await Promise.all([
        f.submit(f.key, request(1, finish)),
        b.submit(f.key, request(1, finish)),
    ]);
    expect(a).toEqual(c);
    expect(a.revision).toBe(2);
    expect(f.calls).toHaveLength(1);
});
it("synthetic: exhausted last check summarizes only earlier evidence", async () => {
    const f = fixture([opening, good, new Error("timeout")], 2);
    await f.begin();
    await f.submit(f.key, request(1, answer));
    const last = await f.submit(f.key, request(2, { ...answer, text: "On Monday." }));
    expect(last.result.stage.boards[0]).toMatchObject({ kind: "LessonSummary", checkedAnswers: 1 });
    expect(last.last).toMatchObject({ text: "On Monday.", feedback: { checked: false } });
    expect(last.remaining + last.finalReserve).toBe(0);
});
