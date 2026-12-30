import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { apiFetch, ApiError } from "@/api/client";
import { useLanguageStore } from "@/store/language";
import type { View } from "../../server/learning/v2/cafe-public";
import { Cafe } from "./Cafe";

vi.mock("@/api/client", async (original) => ({
    ...(await original<typeof import("@/api/client")>()),
    apiFetch: vi.fn(),
}));
// The scene and its hook are real; only the animated drawing has no DOM-test value.
vi.mock("../live/Identity", () => ({ Identity: () => <div aria-hidden="true" /> }));

const api = vi.mocked(apiFetch);
const initialQuestion = "Tell me about your experience.";
const answer = "I manage a small team.";

function packet(revision = 1) {
    return {
        engine: "practice-v2" as const,
        id: "lesson-1",
        revision,
        level: "A2",
        tutor: "kai" as const,
        locale: "ru" as const,
        acceptedAnswers: revision - 1,
        practice: {
            mode: "live" as const,
            model: "z-ai/glm-4.7" as const,
            course: {
                mode: "interview" as const,
                format: "training" as const,
                experience: "junior" as const,
                difficulty: "standard" as const,
            },
            topic: "Team lead",
            question: initialQuestion,
            independent: 0,
            credits: 0,
            helps: 0,
            assisted: 0,
            corrections: 0,
            resume: "",
            attempts: 0,
            accepted: true,
        },
        result: {
            v: 2 as const,
            mode: "interview" as const,
            phase: "Active" as const,
            speech: initialQuestion,
            feedback: null,
            stage: { v: 2 as const, boards: [] as View["result"]["stage"]["boards"] },
        },
    };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

async function open(view: unknown = packet()) {
    api.mockResolvedValueOnce(view);
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    render(
        <MemoryRouter>
            <QueryClientProvider client={cache}>
                <Cafe sessionId="session-1" />
            </QueryClientProvider>
        </MemoryRouter>
    );
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Загрузка…")).not.toBeInTheDocument());
    return { invalidate };
}

function input() {
    return screen.getByRole("textbox");
}
function send() {
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
}
function posts() {
    return api.mock.calls.filter(([, options]) => options?.method === "POST");
}
function expectNoTechnicalCopy() {
    expect(document.body.textContent).not.toMatch(
        /A2|GLM|z-ai|PRACTICE_|INTERNAL|provider|practice-v2/i
    );
}

const dialogMethods = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
beforeEach(() => {
    api.mockReset();
    useLanguageStore.setState({ lang: "ru" });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected network request"));
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: {
            configurable: true,
            value: function (this: HTMLDialogElement) {
                this.setAttribute("open", "");
            },
        },
        close: {
            configurable: true,
            value: function (this: HTMLDialogElement) {
                this.removeAttribute("open");
            },
        },
    });
});

afterEach(() => {
    expect(globalThis.fetch).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    for (const name of ["showModal", "close"]) {
        const descriptor = dialogMethods[name];
        if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
        else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
});

it("changes the interview topic prompt into an answer prompt after starting", async () => {
    const view = packet();
    await open({
        ...view,
        practice: { ...view.practice, topic: "" },
        result: { ...view.result, phase: "Setup" },
    });
    await screen.findByRole("heading", { name: "На какую должность готовимся?" });
    expect(input()).toHaveAttribute("placeholder", "Должность на английском");
    expect(screen.getByText("Можно использовать вымышленный опыт.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Начать занятие" })).toBeDisabled();
    expectNoTechnicalCopy();
    api.mockResolvedValueOnce(packet(2));
    fireEvent.change(input(), { target: { value: "Team lead" } });
    fireEvent.click(screen.getByRole("button", { name: "Начать занятие" }));
    await screen.findByRole("heading", { name: initialQuestion });
    expect(input()).toHaveAttribute("placeholder", "Твой ответ на английском");
    expect(input()).toHaveValue("");
    expect(screen.queryByRole("group", { name: "Выбери пример" })).not.toBeInTheDocument();
    expect(posts()).toHaveLength(1);
    expect(posts()[0][1]?.body).toMatchObject({ action: { kind: "answer", text: "Team lead" } });
});

it("keeps the draft on a localized failure and retries once despite repeated submits", async () => {
    await open();
    await screen.findByRole("heading", { name: initialQuestion });
    const pending = deferred<ReturnType<typeof packet>>();
    api.mockRejectedValueOnce(
        new ApiError(503, "INTERNAL z-ai/glm-4.7", { code: "PRACTICE_BUSY" })
    );
    fireEvent.change(input(), { target: { value: answer } });
    send();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Репетитор временно занят");
    expect(input()).toHaveValue(answer);
    expectNoTechnicalCopy();
    api.mockReturnValueOnce(pending.promise);
    const retry = within(alert).getByRole("button", { name: "Повторить" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    fireEvent.submit(input().closest("form")!);
    fireEvent.keyDown(input(), { key: "Enter", repeat: true });
    expect(posts()).toHaveLength(2);
    expect(posts()[1][1]?.body).toEqual(posts()[0][1]?.body);
    expect(input()).toHaveValue(answer);
    expect(input()).toHaveAttribute("readonly");
    await act(async () => pending.resolve(packet(2)));
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "История" }));
    const history = screen.getByRole("dialog", { name: "История" });
    expect(within(history).getAllByText(answer)).toHaveLength(1);
    expect(posts()).toHaveLength(2);
});

it("checks unknown delivery with GET and never replays the POST", async () => {
    await open();
    await screen.findByRole("heading", { name: initialQuestion });
    fireEvent.change(input(), { target: { value: answer } });
    api.mockRejectedValueOnce(new ApiError(503, "INTERNAL", { code: "PRACTICE_UNCONFIRMED" }));
    send();
    const alert = await screen.findByRole("alert");
    expect(input()).toHaveValue(answer);
    expect(screen.getByRole("button", { name: "Отправить" })).toBeDisabled();
    fireEvent.submit(input().closest("form")!);
    const next = {
        ...packet(2),
        history: [
            { author: "you", text: answer },
            { author: "kai", text: "How do you help your team?" },
        ],
    };
    api.mockResolvedValueOnce(next);
    fireEvent.click(within(alert).getByRole("button", { name: "Проверить занятие" }));
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(posts()).toHaveLength(1);
    expect(api.mock.calls[2][0]).toBe("/chat/practice?sessionId=session-1&ui=ru");
    expect(api.mock.calls[2][1]?.method).toBeUndefined();
    expectNoTechnicalCopy();
});

it("replaces help content while preserving a draft and keeping help out of learner history", async () => {
    await open();
    await screen.findByRole("heading", { name: initialQuestion });
    fireEvent.change(input(), { target: { value: answer } });
    for (const [label, text, revision] of [
        ["Подсказка", "Начни с описания своей команды.", 2],
        ["Объяснить", "Расскажи о своих обязанностях.", 3],
    ] as const) {
        api.mockResolvedValueOnce({
            ...packet(revision),
            acceptedAnswers: 0,
            result: { ...packet().result, speech: text },
        });
        fireEvent.click(screen.getByRole("button", { name: label }));
        await screen.findByRole("heading", { name: text });
        expect(input()).toHaveValue(answer);
    }
    expect(
        screen.queryByRole("heading", { name: "Начни с описания своей команды." })
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "История" }));
    const history = screen.getByRole("dialog", { name: "История" });
    expect(within(history).queryByText(answer)).not.toBeInTheDocument();
    expect(posts().map(([, options]) => (options?.body as { action: unknown }).action)).toEqual([
        { kind: "help", request: "scaffold" },
        { kind: "help", request: "explain" },
    ]);
});

it("finishes into a structured result using only supplied evidence and refreshes history metrics", async () => {
    const { invalidate } = await open();
    await screen.findByRole("heading", { name: initialQuestion });
    api.mockResolvedValueOnce(packet(2));
    fireEvent.change(input(), { target: { value: answer } });
    send();
    await waitFor(() => expect(input()).toHaveValue(""));
    const review = {
        ...packet(3),
        move: "finish",
        completedAt: "2026-12-30T12:00:00Z",
        examples: {
            independent: answer,
            assisted: "I support my colleagues.",
            revision: {
                before: "I work here since May.",
                after: "I have worked here since May.",
                reason: "Период продолжается сейчас.",
            },
        },
        nextStep: "Расскажи о решённой проблеме.",
        result: {
            ...packet().result,
            phase: "Closed",
            speech: "Занятие завершено.",
            stage: {
                v: 2,
                boards: [
                    {
                        kind: "LessonSummary",
                        reason: "student",
                        checkedAnswers: 1,
                        facts: [],
                        review: [],
                    },
                ],
            },
        },
    };
    api.mockResolvedValueOnce(review);
    fireEvent.change(input(), { target: { value: "Unsent draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));
    const confirmation = screen.getByRole("dialog", { name: "Завершить занятие?" });
    expect(confirmation).toHaveTextContent("он не будет отправлен");
    fireEvent.click(within(confirmation).getByRole("button", { name: "Завершить" }));
    const result = await screen.findByRole("article", { name: "Итог занятия" });
    expect(within(result).getByRole("heading", { name: "Твоя фраза" })).toBeInTheDocument();
    expect(within(result).getByText(answer)).toBeInTheDocument();
    expect(within(result).getByRole("heading", { name: "Ответ с подсказкой" })).toBeInTheDocument();
    expect(within(result).getByText("I have worked here since May.")).toBeInTheDocument();
    expect(within(result).getByText("Период продолжается сейчас.")).toBeInTheDocument();
    expect(within(result).getByText("Расскажи о решённой проблеме.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Продолжить практику" })).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["progress"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["sessions"] });
    fireEvent.click(screen.getAllByRole("button", { name: "История" })[0]);
    const history = screen.getByRole("dialog", { name: "История" });
    expect(within(history).getAllByText(answer)).toHaveLength(1);
    expect(history).not.toHaveTextContent("Finish.");
    expect(history).not.toHaveTextContent("Unsent draft");
    expectNoTechnicalCopy();
});

it.each(["empty", "archived"] as const)(
    "shows an honest %s result without inventing achievements or scores",
    async (kind) => {
        const view = packet();
        const archivedText = "Старый итог: продолжай практику <script>alert(1)</script>.";
        await open({
            ...view,
            acceptedAnswers: kind === "empty" ? 0 : undefined,
            result: {
                ...view.result,
                phase: "Closed",
                speech: archivedText,
                stage: {
                    v: 2,
                    boards:
                        kind === "empty"
                            ? [
                                  {
                                      kind: "LessonSummary",
                                      reason: "student",
                                      review: [],
                                      checkedAnswers: 0,
                                  },
                              ]
                            : [],
                },
            },
        });
        const result = await screen.findByRole("article", { name: "Итог занятия" });
        expect(result).toHaveTextContent(
            kind === "empty" ? "пока нет ответов для разбора" : "нет подробного разбора"
        );
        expect(
            within(result).queryByRole("heading", { name: "Что получилось" })
        ).not.toBeInTheDocument();
        expect(
            within(result).queryByRole("heading", { name: "Что улучшить" })
        ).not.toBeInTheDocument();
        expect(result.textContent).not.toMatch(/%|балл|рейтинг/);
        if (kind === "archived") {
            expect(result).toHaveTextContent(archivedText);
            expect(result.querySelector("script")).toBeNull();
        }
        expectNoTechnicalCopy();
        expect(posts()).toHaveLength(0);
    }
);
