import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { sqlite } from "./sqlite.ts";
import { BeforeSendError, sessions } from "./sessions.ts";
import { authorizedLessons } from "./authorized.ts";
import { verifyAccessToken } from "../../auth.ts";
import { opening, scripted } from "./test-model.ts";

vi.mock("../../auth.ts", () => ({ verifyAccessToken: vi.fn() }));
const topic = () => ({
    revision: 0,
    id: randomUUID(),
    command: { v: 2, kind: "topic", topic: "Travel" },
});
function fixture(provider: Parameters<typeof sessions>[1]) {
    const db = new DatabaseSync(":memory:");
    const repo = sqlite(db);
    const owner = randomUUID();
    let now = 0;
    const service = sessions(repo, provider, () => now, {
        timeoutMs: 100,
        leaseMs: 200,
        redeliveryMs: 40,
    });
    const { session } = service.create(owner, 4);
    const key = { session, owner };
    const request = topic();
    return {
        db,
        repo,
        service,
        key,
        request,
        expire: () => {
            now = 201;
        },
        receipt: () => repo.atomic(key, (t) => t.receipt(request.id)),
    };
}
it("synthetic auth: binds operations to verified identity and fails closed", async () => {
    const f = fixture(scripted(opening).model);
    const bind = () =>
        authorizedLessons(
            { SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "", SUPABASE_SECRET_KEY: "" },
            "test",
            f.service,
            { requests: 2, reserve: 1 }
        );
    vi.mocked(verifyAccessToken).mockRejectedValueOnce(new Error("INVALID_TOKEN"));
    await expect(bind()).rejects.toThrow("INVALID_TOKEN");
    const payload = {
        userId: randomUUID(),
        email: null,
        aud: "authenticated",
        exp: 123,
        providerAvatarUrl: null,
    };
    vi.mocked(verifyAccessToken).mockResolvedValueOnce(payload);
    const foreign = await bind();
    await expect(foreign.submit(f.key.session, f.request)).rejects.toThrow("SESSION_NOT_FOUND");
    vi.mocked(verifyAccessToken).mockResolvedValueOnce({ ...payload, userId: f.key.owner });
    const own = await bind();
    await expect(
        own.submit(f.key.session, { ...f.request, owner: payload.userId })
    ).rejects.toThrow();
    expect((await own.submit(f.key.session, f.request)).revision).toBe(1);
    f.db.close();
});
it("integration: accepted intent survives pre-dispatch failure without provider or debit", async () => {
    const script = scripted(opening);
    const f = fixture(script.model);
    f.db.exec(
        "CREATE TRIGGER fault BEFORE UPDATE ON attempts BEGIN SELECT RAISE(ABORT,'dispatch'); END"
    );
    await expect(f.service.submit(f.key, f.request)).rejects.toThrow("dispatch");
    expect(f.service.restore(f.key).operation).toMatchObject({
        status: "accepted",
        retryAfterMs: 40,
    });
    f.expire();
    await f.service.submit(f.key, f.request);
    await f.service.acknowledge(f.key, f.request.id);
    expect(f.receipt()).toMatchObject({ userQuota: 0, outcome: "technical_error" });
    expect(script.calls).toHaveLength(0);
    f.db.close();
});
it.each([new BeforeSendError(), "bad", opening])(
    "integration: delivery and quota %#",
    async (step) => {
        const f = fixture(scripted(step).model);
        await f.service.submit(f.key, f.request);
        expect(f.receipt()?.userQuota).toBe(0);
        await f.service.submit(f.key, { ...f.request, id: f.request.id.toUpperCase() });
        for (let i = 0; i < 2; i++) await f.service.acknowledge(f.key, f.request.id);
        expect(f.receipt()).toMatchObject({
            quota: 1,
            userQuota: Number(step === opening),
            outcome: step === opening ? "applied" : "technical_error",
        });
        f.db.close();
    }
);
it("integration: expired worker without competing recovery cannot publish", async () => {
    const f = fixture(scripted(opening).model);
    const started = f.service.submit(f.key, f.request);
    f.expire();
    await expect(started).rejects.toThrow("ATTEMPT_EXPIRED");
    expect(f.service.restore(f.key)).toMatchObject({
        revision: 0,
        operation: { status: "unknown" },
    });
    await f.service.submit(f.key, f.request);
    expect(f.receipt()).toMatchObject({ outcome: "unknown", userQuota: 0 });
    f.db.close();
});
it("integration: timeout aborts provider and a late meter never replaces the fallback", async () => {
    vi.useFakeTimers();
    try {
        let signal!: AbortSignal;
        let release!: () => void;
        const f = fixture(
            (prompt, s) =>
                new Promise((resolve) => {
                    signal = s;
                    release = () => resolve(scripted(opening).model(prompt));
                })
        );
        const started = f.service.submit(f.key, f.request);
        await vi.advanceTimersByTimeAsync(100);
        const fallback = await started;
        expect(signal.aborted).toBe(true);
        expect(f.receipt()).toMatchObject({ outcome: "unknown", userQuota: 0 });
        release();
        await vi.advanceTimersByTimeAsync(1);
        expect(f.service.restore(f.key)).toEqual({ ...fallback, pending: null });
        expect(f.db.prepare("select meter from attempts").get()?.meter).toContain("inputTokens");
        f.db.close();
    } finally {
        vi.useRealTimers();
    }
});
