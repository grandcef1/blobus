import type { Model, Prompt } from "./internal.ts";

export function scripted(...steps: unknown[]) {
    const calls: Prompt[] = [];
    const model: Model = (input) => {
        calls.push(input);
        const step = steps[calls.length - 1];
        if (step instanceof Error) throw step;
        if (step === undefined) throw new Error("Unscripted call");
        return {
            raw: typeof step === "string" ? step : JSON.stringify(step),
            meter: { inputTokens: 12, outputTokens: 8, estimatedUsd: null },
        };
    };
    return { model, calls };
}
export const opening = { v: 2, action: "ASK_FOLLOW_UP", speech: "When did you arrive?" };
export const good = {
    v: 2,
    action: "CONTINUE_DIALOGUE",
    speech: "What did you see first?",
    assessment: { verdict: "relevant", feedback: "You made the time clear." },
};
export const correction = { kind: "CorrectionBoard", quote: "I arrive", suggestion: "I arrived" };
export const minor = {
    ...good,
    assessment: { verdict: "minor", feedback: "The time was clear. Use arrived." },
    boards: [correction],
};
export const retry = { kind: "RetryBoard", taskId: 1, hint: "Try the past tense." };
export const explain = {
    v: 2,
    action: "EXPLAIN",
    speech: "Tell me the time you got here.",
    boards: [{ kind: "ExplanationBoard", text: "When asks about time." }],
};
