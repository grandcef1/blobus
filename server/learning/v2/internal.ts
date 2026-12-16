import { Memory } from "./coaching.ts";
import { z } from "zod";
import {
    Comparison,
    Correction,
    EndReason,
    Explanation,
    Feedback,
    Id,
    Mode,
    Phase,
    Prose,
    Retry,
    Result,
    version,
    type Command,
} from "./public.ts";

export const Action = z.enum(["CONTINUE_DIALOGUE", "ASK_FOLLOW_UP", "EXPLAIN", "FINISH_LESSON"]);
export type Action = z.infer<typeof Action>;
const Verdict = z.enum(["relevant", "irrelevant", "unclear", "minor", "blocking"]);
const Dimension = z.enum(["yes", "no", "unknown"]);
export const Rubric = z.strictObject({
    relevant: Dimension,
    understandable: Dimension,
    grammarCorrect: Dimension,
    vocabularyCorrect: Dimension,
    levelAppropriate: Dimension,
    independent: Dimension,
    needsClarification: Dimension,
});
export const Proposal = z.strictObject({
    v: version,
    action: Action,
    speech: Prose,
    assessment: z
        .strictObject({ verdict: Verdict, rubric: Rubric.optional(), feedback: Prose.optional() })
        .optional(),
    boards: z
        .array(z.discriminatedUnion("kind", [Explanation, Comparison, Correction, Retry]))
        .max(2)
        .default([]),
});
export type Proposal = z.infer<typeof Proposal>;
export const Evidence = z.strictObject({
    answerId: Id,
    skill: z.literal("communicate"),
    rubric: Rubric.optional(),
    verdict: Verdict.exclude(["unclear"]),
});
const Count = z.int().nonnegative();
export const Usage = z.strictObject({
    requests: Count,
    inputTokens: Count.nullable(),
    outputTokens: Count.nullable(),
    retries: Count,
    estimatedUsd: z.number().nonnegative().nullable(),
});
export const State = z.strictObject({
    memory: Memory.optional(),
    v: version,
    mode: Mode,
    phase: Phase,
    topic: Prose.nullable(),
    reason: EndReason.nullable(),
    remaining: Count,
    finalReserve: Count.max(1),
    usage: Usage,
    last: z.strictObject({ id: Id, text: z.string().max(2000), feedback: Feedback }).nullable(),
    evidence: z.array(Evidence),
    review: z.array(Correction).max(2),
    previousSpeech: Prose,
    final: Result.nullable(),
});
export type State = z.infer<typeof State>;
export type Prompt = {
    topic: string;
    goal: string;
    previousSpeech: string;
    command: Command;
    answerId: number;
    final: boolean;
};
export const Meter = z.strictObject({
    inputTokens: Count.nullable(),
    outputTokens: Count.nullable(),
    estimatedUsd: z.number().nonnegative().nullable(),
});
export type Model = (input: Prompt) => { raw: string; meter: z.infer<typeof Meter> };
export interface Strategy {
    mode: Mode;
    goal: string;
    allow: (command: Command) => readonly Action[];
    present: (
        proposal: Proposal,
        review: State["review"],
        command: Command
    ) => Pick<Proposal, "boards"> & { review: State["review"] };
}
