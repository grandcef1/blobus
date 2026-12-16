import { describe, it, expect } from "vitest";
import { setup, turn, transition } from "./engine.ts";
import { speaking } from "./speaking.ts";
import { State } from "./internal.ts";
import { Mode, Result } from "./public.ts";
import { scripted, opening, good, minor, correction, retry, explain } from "./test-model.ts";

const topic = { v: 2, kind: "topic", topic: "Travel" };
const finish = { v: 2, kind: "finish" };
const answer = (text = "Yesterday.") => ({ v: 2, kind: "answer", text });
const help = (request = "explain") => ({ v: 2, kind: "help", request });
function lesson(...steps: unknown[]) {
    const { model, calls } = scripted(opening, ...steps);
    const { state } = turn(setup(10), topic, model);
    return { state, model, calls };
}
describe("Speaking corpus", () => {
    it.each([
        "Yesterday.",
        "It was on the eve of the festival that I arrived.",
        "I got in yesterday.",
    ])("accepts %s", (text) => {
        const { state, model } = lesson(good);
        const step = turn(state, answer(text), model);
        expect(step.state.evidence[0].verdict).toBe("relevant");
        expect(step.result.stage.boards).toEqual([]);
        expect(step.result.speech).toBe(good.speech);
        expect(state.last).toBeNull();
    });
    it("long but unrelated", () => {
        const { state, model } = lesson({
            ...opening,
            assessment: { verdict: "irrelevant", feedback: "I asked about time." },
        });
        expect(
            turn(state, answer("The weather on Mars is really quite different from ours."), model)
                .state.evidence[0].verdict
        ).toBe("irrelevant");
    });
    it.each(["explain", "translate"])("help: %s", (request) => {
        const speech = request === "translate" ? "Когда ты приехал?" : explain.speech;
        const { state, model, calls } = lesson({ ...explain, speech }, good);
        const step = turn(state, help(request), model);
        expect(step.result.speech).toBe(speech);
        expect(step.state.evidence).toEqual([]);
        expect(step.state.last).toBeNull();
        expect(turn(step.state, answer(), model).state.last?.feedback.checked).toBe(true);
        expect(calls[2].previousSpeech).toBe(opening.speech);
    });
    it("changes topic", () => {
        const { state, model, calls } = lesson({ ...opening, speech: "What do you read?" });
        const step = turn(state, { ...topic, topic: "Books" }, model);
        expect(calls[1].topic).toBe("Books");
        expect(step.state.topic).toBe("Books");
        expect(step.state.evidence).toEqual([]);
    });
    it("defers minor corrections and accepts self-correction", () => {
        const { state, model } = lesson(minor, good);
        const first = turn(state, answer("I arrive yesterday."), model);
        expect(first.result.stage.boards).toEqual([]);
        expect(first.result.feedback).toBeNull();
        const next = turn(first.state, answer("I arrived yesterday."), model);
        expect(next.state.evidence.map((e) => e.verdict)).toEqual(["minor", "relevant"]);
        const done = turn(next.state, finish, model);
        expect(done.result.feedback?.answerId).toBe(2);
        expect(done.result.stage.boards[0]).toMatchObject({ review: [correction] });
    });
    it("can show a gentle correction immediately", () => {
        const { state, model } = lesson(minor);
        expect(
            turn(state, answer("I arrive yesterday."), model, speaking("immediate")).result.stage
                .boards
        ).toEqual([correction]);
    });
    it("blocking mistake, explanation, optional retry", () => {
        const { state, model } = lesson(
            {
                ...minor,
                action: "ASK_FOLLOW_UP",
                speech: "Do you mean yesterday?",
                assessment: { verdict: "blocking", feedback: "The time is unclear." },
                boards: [correction, retry],
            },
            explain,
            good
        );
        const a = turn(state, answer("I arrive yesterday tomorrow."), model);
        expect(a.result.stage.boards).toEqual([correction, retry]);
        const b = turn(a.state, help(), model);
        expect(b.state.last).toEqual(a.state.last);
        expect(turn(b.state, answer(), model).state.evidence[1].verdict).toBe("relevant");
    });
    it("last available request, no hidden extra generation", () => {
        const { model, calls } = scripted(opening, good);
        const a = turn(setup(1), topic, model);
        const b = turn(a.state, answer(), model);
        expect(b.result.feedback).toEqual({
            answerId: 1,
            checked: true,
            text: good.assessment.feedback,
        });
        expect(b.state.reason).toBe("limit");
        expect(b.state.phase).toBe("Closed");
        expect(b.state.usage).toEqual({
            requests: 2,
            inputTokens: 24,
            outputTokens: 16,
            retries: 0,
            estimatedUsd: null,
        });
        expect(calls[1].final).toBe(true);
        expect(State.parse(b.state)).toEqual(b.state);
        expect(Result.parse(b.result)).toEqual(b.result);
    });
    it("student finish is idempotent and late answer rejected", () => {
        const { state, model, calls } = lesson(good);
        const a = turn(state, answer(), model);
        const b = turn(a.state, finish, model);
        expect(b.state.reason).toBe("student");
        expect(turn(b.state, finish, model).result).toBe(b.result);
        expect(() => turn(b.state, answer(), model)).toThrow("LESSON_CLOSED");
        expect(calls).toHaveLength(2);
    });
    it("natural finish", () => {
        const { state, model } = lesson({ ...good, action: "FINISH_LESSON" });
        expect(turn(state, answer(), model).state.reason).toBe("natural");
    });
    it("provider fails during final assessment", () => {
        const { model } = scripted(opening, new Error("timeout"));
        const a = turn(setup(2, 0), topic, model);
        const b = turn(a.state, answer(), model);
        expect(b.state.last?.text).toBe("Yesterday.");
        expect(b.result.feedback?.checked).toBe(false);
        expect(b.state.evidence).toEqual([]);
        expect(b.state.reason).toBe("limit");
    });
    it("requires topic and permits immediate exit without assessment", () => {
        const { model, calls } = scripted();
        expect(() => turn(setup(1), answer(), model)).toThrow("TOPIC_REQUIRED");
        expect(turn(setup(1), finish, model).result.feedback).toBeNull();
        expect(calls).toEqual([]);
    });
    it("pure phase order", () => {
        let s = setup(1);
        expect(() => transition(s, "Summary")).toThrow();
        for (const phase of ["Active", "Closing", "Feedback", "Summary", "Closed"] as const) {
            const next = transition(s, phase);
            expect(next).not.toBe(s);
            s = next;
        }
        expect(() => transition(s, "Active")).toThrow();
        expect(Mode.options).toEqual(["general", "grammar", "speaking", "interview"]);
    });
});

it("keeps the final reserve available when asked for help", () => {
    const { model, calls } = scripted(opening, good);
    const a = turn(setup(1), topic, model);
    expect(a.result.phase).toBe("Closing");
    const b = turn(a.state, help(), model);
    expect(b.state).toBe(a.state);
    expect(calls).toHaveLength(1);
    expect(turn(b.state, answer(), model).result.feedback?.checked).toBe(true);
    expect(turn(a.state, finish, model).state.reason).toBe("student");
});
it("never spends a reserved request to open a topic", () => {
    const { model, calls } = scripted();
    const step = turn(setup(0), topic, model);
    expect(step.state.reason).toBe("limit");
    expect(step.state.evidence).toEqual([]);
    expect(calls).toHaveLength(0);
});
