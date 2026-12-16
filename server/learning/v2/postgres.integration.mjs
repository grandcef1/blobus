// Run explicitly with Node 24. Always creates a disposable loopback-only database.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { postgres } from "./postgres.ts";
import { sessions, BeforeSendError } from "./sessions.ts";
import { scripted, opening, good, minor, correction, explain } from "./test-model.ts";

const { Pool } = createRequire(resolve(process.argv[2] ?? ".", "package.json"))("pg");
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" }).trim();
const password = randomUUID();
const container = docker(
    "run",
    "--rm",
    "-d",
    "--pull=never",
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=" + password,
    "postgres:16"
);
const pools = [];
try {
    const port = Number(docker("port", container, "5432/tcp").split(":").at(-1));
    assert.ok(port > 0);
    function pool(user = "postgres") {
        const p = new Pool({
            host: "127.0.0.1",
            port,
            user,
            database: "postgres",
            password,
            max: 1,
            ssl: false,
            connectionTimeoutMillis: 3000,
        });
        pools.push(p);
        return p;
    }
    const admin = pool(),
        left = pool("lesson_test"),
        right = pool("lesson_test");
    for (let i = 0; i < 60; i++) {
        try {
            await admin.query("select 1");
            break;
        } catch {
            await sleep(250);
        }
    }
    const sql = async (q, args) => (await admin.query(q, args)).rows;
    console.log(await sql("show server_version"));
    await sql(
        "create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls"
    );
    await sql(
        readFileSync(
            new URL("../../../supabase/migrations/20261216150000_learning_v2.sql", import.meta.url),
            "utf8"
        )
    );
    await sql(
        "create role lesson_test login noinherit password '" +
            password +
            "'; grant blobus_learning_v2 to lesson_test with inherit false, set true"
    );
    const owner = randomUUID(),
        foreign = randomUUID();
    await sql("insert into auth.users values($1),($2)", [owner, foreign]);
    const a = postgres(left),
        b = postgres(right);
    assert.notEqual(
        (await left.query("select pg_backend_pid() pid")).rows[0].pid,
        (await right.query("select pg_backend_pid() pid")).rows[0].pid
    );
    const topic = { v: 2, kind: "topic", topic: "Travel" };
    const answer = { v: 2, kind: "answer", text: "I arrive yesterday." };
    const finish = { v: 2, kind: "finish" };
    const cmd = (revision, command) => ({ id: randomUUID(), revision, command });
    const script = scripted(opening, minor, explain, good);
    const svc = sessions(a, script.model),
        other = sessions(b, script.model);
    const create = async (budget = 5) => ({
        owner,
        session: (await svc.create(owner, budget)).session,
    });
    const key = await create(3);
    const start = cmd(0, topic),
        turn = cmd(1, answer);
    await svc.submit(key, start);
    const first = await svc.submit(key, turn);
    const help = cmd(2, { v: 2, kind: "help", request: "translate" });
    await other.submit(key, help);
    const active = await svc.restore(key);
    assert.deepEqual(active.review, [correction]);
    assert.deepEqual(active.result.stage.boards, explain.boards);
    assert.equal(active.last.text, answer.text);
    assert.deepEqual(await other.submit(key, turn), first);
    await assert.rejects(other.submit(key, { ...turn, command: finish }), /COMMAND_CONFLICT/);
    await assert.rejects(other.submit(key, cmd(1, answer)), /REVISION_CONFLICT/);
    const wrong = { ...key, owner: foreign };
    await assert.rejects(other.restore(wrong), /SESSION_NOT_FOUND/);
    await assert.rejects(other.submit(wrong, turn), /SESSION_NOT_FOUND/);
    await assert.rejects(other.acknowledge(wrong, turn.id), /SESSION_NOT_FOUND/);
    for (const field of ["owner", "quota", "userQuota", "remaining"])
        await assert.rejects(other.submit(key, { ...cmd(3, answer), [field]: owner }));
    const read = (k, c) => b.atomic(k, (t) => t.receipt(c.id), c.id);
    assert.equal((await read(key, turn)).userQuota, 0);
    await Promise.all([svc.acknowledge(key, turn.id), other.acknowledge(key, turn.id)]);
    assert.equal((await read(key, turn)).userQuota, 1);
    assert.equal(active.finalReserve, 1);
    const final = await svc.submit(key, cmd(3, answer));
    assert.equal(final.reason, "limit");
    assert.equal(final.finalReserve, 0);
    assert.deepEqual(await other.restore(key), { ...final, pending: null });
    assert.equal((await read(key, turn)).lesson.state.evidence.length, 1);
    await assert.rejects(svc.submit(key, cmd(4, answer)), /LESSON_CLOSED/);
    assert.deepEqual(await svc.submit(key, cmd(3, finish)), final);
    assert.equal(script.calls.length, 4);
    console.log("PASS replay, conflicts, auth, delivery, reserve, evidence, scene and review");

    const k = await create(),
        request = cmd(0, topic);
    const gate = Promise.withResolvers(),
        entered = Promise.withResolvers();
    const slow = sessions(a, () => {
        entered.resolve();
        return gate.promise;
    });
    const running = slow.submit(k, request);
    await entered.promise;
    await assert.rejects(other.submit(k, request), /IN_PROGRESS/);
    await assert.rejects(other.submit(k, cmd(0, topic)), /SESSION_BUSY/);
    assert.equal((await other.restore(k)).operation.status, "processing");
    gate.resolve(scripted(opening).model({}));
    await running;
    const duplicate = cmd(1, answer);
    const model = scripted(good);
    const pair = [sessions(a, model.model), sessions(b, model.model)];
    const results = await Promise.allSettled(pair.map((s) => s.submit(k, duplicate)));
    assert.ok(results.some((r) => r.status === "fulfilled"));
    for (const r of results)
        if (r.status === "rejected") assert.match(r.reason.message, /IN_PROGRESS/);
    assert.equal(model.calls.length, 1);
    assert.equal((await a.read(k)).current.state.evidence.length, 1);
    const exits = await Promise.all(pair.map((s) => s.submit(k, cmd(2, finish))));
    assert.deepEqual(exits[0], exits[1]);
    assert.equal(exits[0].revision, 3);
    console.log("PASS independent connections, duplicate answer and simultaneous finish");

    await sql(
        "create function fail() returns trigger language plpgsql as $$begin raise exception 'injected'; end$$"
    );
    const fail = await create(),
        m = scripted(opening, good),
        worker = sessions(a, m.model);
    const c = cmd(0, topic);
    await sql(
        "create trigger fault before insert on learning_v2.receipts for each row execute function fail()"
    );
    await assert.rejects(worker.submit(fail, c), /injected/);
    assert.equal((await other.restore(fail)).operation.status, "prepared");
    assert.equal((await other.restore(fail)).revision, 0);
    assert.equal(await read(fail, c), undefined);
    await sql("drop trigger fault on learning_v2.receipts");
    await other.submit(fail, c);
    assert.equal(m.calls.length, 1);
    const lost = cmd(1, answer);
    await sql(
        "create trigger fault before update on learning_v2.lessons for each row when (old.pending is not null) execute function fail()"
    );
    await assert.rejects(worker.submit(fail, lost), /injected/);
    await sql("drop trigger fault on learning_v2.lessons");
    const expire = (k) =>
        sql(
            "update learning_v2.lessons set pending=jsonb_set(pending,'{expires}','0') where id=$1",
            [k.session]
        );
    await expire(fail);
    assert.equal((await other.restore(fail)).operation.status, "unknown");
    const recovered = await other.submit(fail, lost);
    assert.equal(recovered.last.feedback.checked, false);
    assert.equal(recovered.last.text, answer.text);
    assert.equal((await read(fail, lost)).provider.meter, null);
    assert.equal((await read(fail, lost)).outcome, "unknown");
    const late = Promise.withResolvers(),
        waiting = Promise.withResolvers();
    const stale = cmd(2, answer);
    const pending = sessions(a, () => {
        waiting.resolve();
        return late.promise;
    }).submit(fail, stale);
    await waiting.promise;
    await expire(fail);
    await other.submit(fail, stale);
    late.resolve(scripted(good).model({}));
    await assert.rejects(pending, /ATTEMPT_EXPIRED/);
    assert.equal((await read(fail, stale)).provider.meter.inputTokens, 12);
    assert.equal((await a.read(fail)).current.state.evidence.length, 0);
    for (const [index, step] of [new BeforeSendError(), "invalid", good].entries()) {
        const next = cmd(3 + index, answer);
        await sessions(a, scripted(step).model).submit(fail, next);
        await other.acknowledge(fail, next.id);
        const receipt = await read(fail, next);
        assert.equal(receipt.userQuota, Number(index === 2));
        assert.equal(receipt.outcome, index === 2 ? "applied" : "technical_error");
    }
    console.log("PASS rollback, recovery, late meter, pre-send, invalid, explicit retry");
    const client = await admin.connect();
    try {
        const roleQuery = async (q, args) => (await client.query(q, args)).rows;
        for (const role of ["anon", "authenticated", "service_role"]) {
            await roleQuery("set role " + role);
            for (const query of [
                "select * from learning_v2.lessons",
                "update learning_v2.receipts set user_quota=1",
                "update learning_v2.lessons set revision=0",
            ])
                await assert.rejects(roleQuery(query), (e) => e.code === "42501");
            await roleQuery("reset role");
        }
        await roleQuery("set role blobus_learning_v2");
        await roleQuery("select set_config('blobus.owner',$1,false)", [foreign]);
        for (const table of ["lessons", "receipts", "attempts"])
            assert.deepEqual(await roleQuery("select * from learning_v2." + table), []);
        assert.deepEqual(
            await roleQuery("update learning_v2.receipts set user_quota=0 returning *"),
            []
        );
        await assert.rejects(
            roleQuery("update learning_v2.lessons set user_id=$1", [foreign]),
            (e) => e.code === "42501"
        );
        console.log("PASS role grants and RLS");
    } finally {
        client.release(true);
    }
} finally {
    await Promise.all(pools.map((p) => p.end()));
    docker("stop", "-t", "1", container);
}
