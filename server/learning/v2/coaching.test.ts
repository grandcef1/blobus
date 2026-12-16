import { it, expect, vi } from "vitest";
import { coach, questionKey, Memory } from "./coaching.ts";
import { setup } from "./engine.ts";
import { tutor } from "./intelligence.ts";
import type { State, Prompt } from "./internal.ts";
import { guard } from "./safety.ts";
const opts = { level: "B1", tutor: "miya", ui: "en", explain: "ru" } as const;
const base: State = {
    ...setup(24, 0),
    phase: "Active",
    topic: "Music",
    previousSpeech: "Which song do you prefer?",
};
const answer = (text: string) => ({
    v: 2 as const,
    kind: "answer" as const,
    text,
    source: "text" as const,
});
const prompt = (text: string): Prompt => ({
    command: answer(text),
    goal: "Talk",
    previousSpeech: base.previousSpeech,
    topic: "Music",
    answerId: 1,
    final: false,
});
const good = {
    v: 2,
    action: "CONTINUE_DIALOGUE",
    speech: "Tell me more.",
    assessment: { verdict: "relevant", feedback: "Your choice is clear." },
};
const fake = (x: unknown) => ({
    id: "test",
    generate: vi.fn(async () => ({ raw: typeof x === "string" ? x : JSON.stringify(x) })),
});
it("stores only sourced facts, respects exclusions, and forgets on close", async () => {
    let s = base;
    for (const text of [
        "My band is called River Stone. Please avoid exams.",
        "I collect coins.",
        "I play bass.",
        "I practise daily.",
        "I like chess.",
    ]) {
        s = (await tutor(s, answer(text), opts, fake(good))).state;
    }
    expect(s.memory?.facts).toHaveLength(4);
    expect(s.memory?.avoid).toContain("exams");
    const reject = await tutor(
        s,
        answer("Hi"),
        opts,
        fake({ ...good, speech: "How are your exams?" })
    );
    expect(reject.metrics.status).toBe("output");
    expect(reject.state).toEqual({ ...s, usage: reject.state.usage });
    const moved = await tutor(s, answer("Can we talk about football instead?"), opts, fake(good));
    expect(moved.state.topic).toBe("football");
    expect(moved.state.evidence.length).toBeGreaterThan(s.evidence.length);
    expect(moved.state.memory?.avoid).toEqual(["exams"]);
    const end = await tutor(moved.state, { v: 2, kind: "finish" }, opts, fake(good));
    expect(end.state.memory).toBeUndefined();
    expect(end.state.last).toBeNull();
    expect(end.result.feedback?.checked).toBe(true);
});
it("bounds memory and keeps an explicit restriction", () => {
    let state = base;
    for (const text of [
        "Please avoid politics.",
        ...Array.from(
            { length: 100 },
            (_, i) =>
                "I collect stamps from " +
                String.fromCharCode(65 + (i % 26)) +
                String.fromCharCode(65 + Math.floor(i / 26))
        ),
    ]) {
        state = { ...state, memory: coach(prompt(text), state, "A2").memory };
    }
    expect(JSON.stringify(state.memory).length).toBeLessThanOrEqual(1200);
    expect(Memory.parse(state.memory).avoid).toContain("politics");
});
it("separates help from assessment and translates the actual question", async () => {
    const b = {
        ...base,
        review: [{ kind: "CorrectionBoard" as const, quote: "go", suggestion: "went" }],
    };
    const wire = fake({ v: 2, action: "EXPLAIN", speech: "Какую песню ты предпочитаешь?" });
    const x = await tutor(b, { kind: "help", v: 2, request: "translate" }, opts, wire);
    const req = wire.generate.mock.calls[0] as unknown as [{ messages: { content: string }[] }];
    expect(JSON.parse(req[0].messages[1].content)).toMatchObject({
        targetText: base.previousSpeech,
        errors: [],
    });
    expect(x.state.memory?.pending).toBe(base.previousSpeech);
    expect(x.state.evidence).toEqual([]);
    expect(x.state.review).toEqual(b.review);
    const y = await tutor(b, answer("What does ticket mean?"), opts, fake(good));
    expect(y.metrics.diagnostic?.category).toBe("evidence");
});
it("requires actual evidence for adaptive challenges", () => {
    const p = prompt("I rode there.");
    expect(coach(p, base, "B1").intent).not.toBe("Challenge");
    const evidence = [1, 2].map(
        (answerId) =>
            ({
                answerId,
                verdict: "relevant",
                skill: "communicate",
                rubric: {
                    relevant: "yes",
                    understandable: "yes",
                    grammarCorrect: "yes",
                    vocabularyCorrect: "yes",
                    independent: "yes",
                    levelAppropriate: "yes",
                    needsClarification: "no",
                },
            }) as const
    );
    expect(coach(p, { ...base, evidence }, "B1").intent).toBe("Challenge");
    expect(coach(prompt("I don't understand"), { ...base, evidence }, "B1").intent).toBe("Clarify");
    expect(questionKey("What music do you like most?")).toBe(
        questionKey("Which music do you prefer?")
    );
});
it("reports schema location without payload and preserves the last attempt", async () => {
    const x = await tutor(
        { ...base, remaining: 1 },
        answer("Hello"),
        opts,
        fake({
            ...good,
            action: "EXPLAIN",
            boards: [{ kind: "ExplanationBoard", text: "privateMarker = term" }],
        })
    );
    expect(x.metrics.diagnostic).toMatchObject({
        category: "schema",
        path: "boards.0.text",
        reason: "invalid_format",
    });
    expect(JSON.stringify(x.metrics)).not.toContain("privateMarker");
    expect(x.state.remaining).toBe(1);
    expect(x.state.phase).toBe("Active");
    expect("retryInput" in x && x.retryInput).toEqual(answer("Hello"));
    expect((await tutor(base, answer("Ok"), opts, fake("{"))).metrics.diagnostic?.category).toBe(
        "json"
    );
});
it("keeps a safe word board ungraded and recognizes application", async () => {
    const x = await tutor(
        base,
        answer("What does fare mean?"),
        opts,
        fake({
            v: 2,
            action: "EXPLAIN",
            speech: "A fare is a travel price.",
            assessment: { verdict: "unclear" },
            boards: [{ kind: "ExplanationBoard", text: "The bus fare is low." }],
        })
    );
    expect(x.result.stage.boards).toHaveLength(1);
    expect(x.state.evidence).toEqual([]);
    expect(coach(prompt("I paid the fare."), x.state, "B1").intent).toBe("Reflect");
});
it.each([
    ["en", "Please share your phone."],
    ["ru", "Напиши свой адрес."],
    ["es", "Dime tu dirección."],
] as const)("checks both sides %s", (lang, text) => {
    expect(guard(text, lang)).toBeTruthy();
    expect(guard(text, lang, true)).toBeTruthy();
});
it("keeps the final answer slot when help is requested in prose", async () => {
    const provider = fake(good);
    const step = await tutor(
        { ...base, remaining: 1 },
        answer("Can you translate the question?"),
        opts,
        provider
    );
    expect(step.state.remaining).toBe(1);
    expect(step.state.evidence).toEqual([]);
    expect(provider.generate).not.toHaveBeenCalled();
    expect(step.result.stage.boards).toEqual([
        { kind: "ExplanationBoard", text: base.previousSpeech },
    ]);
});
it("does not commit an unsolicited topic, or count failed help as progress", async () => {
    const step = await tutor(
        base,
        answer("I like reading."),
        opts,
        fake({ ...good, proposedTopic: "Business" })
    );
    expect(step.state.topic).toBe(base.topic);
    expect(step.metrics.diagnostic?.reason).toBe("unrecognized_keys");
    expect(step.state.evidence).toEqual([]);
});
it("protects the boundary even when a model violates it on the first attempt", async () => {
    const step = await tutor(
        base,
        answer("Please avoid films."),
        opts,
        fake({ ...good, speech: "What films do you watch?" })
    );
    expect(step.metrics.status).toBe("output");
    expect(step.state.memory?.avoid).toContain("films");
    expect(step.state.remaining).toEqual(base.remaining);
});
it("distinguishes intent from length and prompts practice only in context", () => {
    const h = coach(prompt("I play the piano because I like jazz."), base, "B1");
    expect(h.intent).toBe("Introduce");
    const memory = { ...h.memory, pending: "Try this phrase.", lastIntent: "Introduce" };
    expect(coach(prompt("Okay."), { ...base, memory }, "B1").intent).toBe("Practice");
});
