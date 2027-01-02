import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useLesson } from "./useLesson";

const { navigate, invalidateQueries } = vi.hoisted(() => ({
    navigate: vi.fn(),
    invalidateQueries: vi.fn(),
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-query")>()),
    useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock("@/api/sessions", () => ({ patchSessionSummary: vi.fn() }));

afterEach(() => {
    document.cookie = "blobus_csrf_token=; Max-Age=0";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

const text = "Can we change the meeting time?";
const action = { kind: "answer", text } as const;

function packet(revision = 1) {
    return {
        engine: "practice-v2",
        tutor: "luna",
        locale: "es",
        id: "lesson",
        revision,
        acceptedAnswers: revision - 1,
        practice: { course: { mode: "general" }, topic: "Moving a meeting", accepted: true },
        result: {
            speech: "What would you like to change?",
            phase: "Practice",
            stage: { boards: [] },
        },
    };
}

async function setup(view: unknown = packet()) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    document.cookie = "blobus_csrf_token=test; Path=/";
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(view));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useLesson("session", "es"));
    await waitFor(() => expect(result.current.pending).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/chat/practice?sessionId=session&ui=es");
    expect(result.current.lesson?.locale).toBe("es");
    act(() => result.current.write(text));
    return { result, fetch };
}

function failure(status: number, code: string) {
    return Response.json(
        { error: { code, message: "INTERNAL z-ai/glm-4.7", requestId: "sensitive" } },
        { status }
    );
}

it("sends a single authenticated turn, retains it on refusal and permits an explicit safe retry", async () => {
    const { result, fetch } = await setup();
    fetch.mockResolvedValueOnce(failure(503, "PRACTICE_BUSY"));
    await act(async () => {
        await Promise.all([result.current.send(action), result.current.send(action)]);
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ draft: text, retryMode: "send", canRetry: true });
    expect(result.current.notice).toMatch(/ocupado/);
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).ui).toBe("es");
    expect(fetch.mock.calls[1][1]).toMatchObject({
        credentials: "include",
        method: "POST",
        headers: { "x-csrf-token": "test" },
    });
    fetch.mockResolvedValueOnce(Response.json(packet(2)));
    await act(async () => {
        await Promise.all([result.current.retry(), result.current.retry()]);
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[2][1]?.body).toBe(fetch.mock.calls[1][1]?.body);
    expect(result.current.draft).toBe("");
    expect(result.current.canRetry).toBe(false);
    expect(result.current.lesson?.history.filter((x) => x.author === "you")).toHaveLength(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["progress"] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["sessions"] });
});

it.each([true, false])(
    "reads after unknown delivery without replaying the POST, committed %s",
    async (committed) => {
        const { result, fetch } = await setup();
        fetch.mockResolvedValueOnce(failure(503, "PRACTICE_UNCONFIRMED"));
        await act(async () => result.current.send(action));
        expect(result.current).toMatchObject({ draft: text, retryMode: "refresh", canRetry: true });
        await act(async () => result.current.send(action));
        expect(fetch).toHaveBeenCalledTimes(2);
        fetch.mockResolvedValueOnce(
            Response.json(
                committed
                    ? {
                          ...packet(2),
                          history: [
                              { author: "you", text },
                              { author: "luna", text: "What time would work?" },
                          ],
                      }
                    : packet()
            )
        );
        await act(async () => {
            await result.current.retry();
        });
        expect(fetch.mock.calls.map(([, options]) => options?.method)).toEqual([
            "GET",
            "POST",
            "GET",
        ]);
        expect(result.current.draft).toBe(committed ? "" : text);
        expect(result.current.canRetry).toBe(false);
    }
);

it.each([
    [403, "FORBIDDEN", /acceso/],
    [429, "RATE_LIMITED", /mensajes/],
    [429, "LESSON_QUOTA_MONTHLY", /clases/],
    [429, "CHAT_COOLDOWN", /pausa/],
    [503, "PRACTICE_SERVICE", /servicio/],
    [422, "BAD_REQUEST", /Reformula/],
] as const)("retains the input with a localized %s %s message", async (status, code, pattern) => {
    const { result, fetch } = await setup();
    fetch.mockResolvedValueOnce(failure(status, code));
    await act(async () => result.current.send(action));
    expect(result.current.draft).toBe(text);
    expect(result.current.notice).toMatch(pattern);
    expect(result.current.notice).not.toMatch(/sensitive|glm|INTERNAL|PRACTICE/);
    expect(result.current.canRetry).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
});

it("preserves the answer during assistance and clears a stale retry when edited", async () => {
    const { result, fetch } = await setup();
    for (const request of ["translate", "scaffold", "explain"] as const) {
        fetch.mockResolvedValueOnce(Response.json({ ...packet(2), acceptedAnswers: 0 }));
        await act(async () => result.current.send({ kind: "help", request }));
        expect(result.current.draft).toBe(text);
        expect(
            JSON.parse(String(fetch.mock.calls[fetch.mock.calls.length - 1][1]?.body)).action
        ).toEqual({ kind: "help", request });
        expect(result.current.lesson?.speech.language).toBe("es");
        expect(result.current.lesson?.history.some((x) => x.author === "you")).toBe(false);
    }
    fetch.mockResolvedValueOnce(failure(503, "PRACTICE_BUSY"));
    await act(async () => result.current.send(action));
    act(() => result.current.write("A different answer."));
    expect(result.current.canRetry).toBe(false);
});

it("leaves interview simulation unaided", async () => {
    const { result, fetch } = await setup({
        ...packet(),
        practice: {
            topic: "Junior developer",
            course: { mode: "interview", format: "simulation" },
        },
    });
    await act(async () => result.current.send({ kind: "help", request: "explain" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toBe(text);
});

it("keeps the finish control out of the learner transcript and refreshes the dashboard", async () => {
    const { result, fetch } = await setup();
    fetch.mockResolvedValueOnce(
        Response.json({
            ...packet(2),
            move: "finish",
            acceptedAnswers: 0,
            completedAt: "2026-01-01T00:00:00Z",
            result: { phase: "Closed", speech: "La clase ha terminado.", stage: { boards: [] } },
        })
    );
    const finish = { kind: "answer", text: "Finish." } as const;
    await act(async () => {
        await Promise.all([result.current.send(finish), result.current.send(finish)]);
    });
    expect(result.current.lesson?.history.some((line) => line.author === "you")).toBe(false);
    expect(result.current.lesson?.view.acceptedAnswers).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["progress"] });
});

it("never opens a new lesson to finish an empty setup", async () => {
    const { result, fetch } = await setup({
        ...packet(),
        result: { phase: "Setup", speech: "Elige un tema.", stage: { boards: [] } },
        practice: { course: { mode: "general" }, topic: "" },
    });
    await act(async () => result.current.send({ kind: "answer", text: "Finish." }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toBe(text);
});

it("redirects to placement only when the server confirms the missing level", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(failure(403, "PRACTICE_PLACEMENT_REQUIRED"));
    vi.stubGlobal("fetch", fetch);
    renderHook(() => useLesson("session", "ru"));
    await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith("/onboarding?step=assessment", { replace: true })
    );
    expect(fetch).toHaveBeenCalledTimes(1);
});

it("resolves a stale revision by reading the current lesson without posting the old answer again", async () => {
    const { result, fetch } = await setup();
    fetch
        .mockResolvedValueOnce(failure(409, "LESSON_CONFLICT"))
        .mockResolvedValueOnce(Response.json(packet(2)));
    await act(async () => result.current.send(action));
    expect(result.current.lesson?.view.revision).toBe(2);
    expect(result.current.draft).toBe(text);
    expect(result.current.canRetry).toBe(false);
    expect(fetch.mock.calls.map(([, options]) => options?.method)).toEqual(["GET", "POST", "GET"]);
});

it("clears the retry after an already saved exercise answer is recovered", async () => {
    const { result, fetch } = await setup();
    const solved = { id: 7, type: "choice", status: "correct", attempts: 1, assisted: false };
    fetch
        .mockRejectedValueOnce(new TypeError("Lost acknowledgement"))
        .mockResolvedValueOnce(failure(409, "LESSON_CONFLICT"))
        .mockResolvedValueOnce(Response.json({ ...packet(2), exerciseResults: [solved] }));
    await act(async () =>
        result.current.send({ kind: "exercise", id: 7, operation: "answer", answer: "b" })
    );
    expect(result.current.canRetry).toBe(true);
    await act(async () => result.current.retry());
    expect(result.current.lesson?.view.exerciseResults).toEqual([solved]);
    expect(result.current.canRetry).toBe(false);
    expect(result.current.notice).toBeUndefined();
    expect(result.current.draft).toBe(text);
    expect(fetch.mock.calls.map(([, options]) => options?.method)).toEqual([
        "GET",
        "POST",
        "POST",
        "GET",
    ]);
});

it("preserves conversation history and draft across practice operations and authoritative reload", async () => {
    const { result, fetch } = await setup();
    const before = result.current.lesson?.history;
    for (const [index, operation] of ["start", "answer", "hint", "continue"].entries()) {
        fetch.mockResolvedValueOnce(
            Response.json({
                ...packet(index + 2),
                result: { ...packet().result, speech: "Practice feedback " + index },
            })
        );
        await act(async () =>
            result.current.send({
                kind: "exercise",
                id: 7,
                operation: operation as "start" | "answer" | "hint" | "continue",
                ...(operation === "answer" ? { answer: "went" } : {}),
            })
        );
        expect(result.current.draft).toBe(text);
        expect(result.current.lesson?.history).toEqual(before);
    }
});

it("does not lock the composer after an uncertain exercise outcome", async () => {
    const { result, fetch } = await setup();
    fetch.mockRejectedValueOnce(new TypeError("Offline"));
    await act(async () =>
        result.current.send({ kind: "exercise", id: 7, operation: "answer", answer: "went" })
    );
    expect(result.current.retryMode).toBe("send");
    expect(result.current.draft).toBe(text);
    fetch.mockResolvedValueOnce(Response.json(packet(2)));
    await act(async () => result.current.send(action));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(result.current.draft).toBe("");
});
