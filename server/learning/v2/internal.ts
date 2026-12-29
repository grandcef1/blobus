import type { LanguageQuery } from "./intents.ts";
import { Memory } from "./coaching.ts";
import { z } from "zod";
import {
    Course,
    Comparison,
    Correction,
    EndReason,
    Explanation,
    Feedback,
    Id,
    Mode,
    Observations,
    Material,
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
export const Skill = z.enum([
    "communicate",
    "request",
    "clarify",
    "confirm",
    "recognize",
    "produce",
    "transfer",
    "background",
    "example",
    "outcome",
]);
export type Skill = z.infer<typeof Skill>;
export const Evidence = z.strictObject({
    answerId: Id,
    skill: Skill,
    completed: z.literal(true).optional(),
    source: z
        .strictObject({
            start: z.int().nonnegative(),
            end: z.int().positive(),
            kind: z.enum(["independent", "assisted", "selfCorrection", "repetition", "uncertain"]),
        })
        .optional(),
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
const Study = z
    .strictObject({
        version: z.literal(1),
        course: Course,
        extended: z.literal(true).optional(),
        step: z.int().min(0).max(12),
        tries: Count,
        helps: Count,
        // Older snapshots only identify completed answers. New interviews include
        // all evaluated attempts from their own start, even after reloading.
        evidenceFrom: Count.optional(),
        // One verified sample per completed checkpoint. Never store raw completions.
        samples: z
            .array(
                z.strictObject({
                    answerId: Id,
                    skill: Skill,
                    text: Prose,
                    reply: Prose.optional(),
                    attempts: Count.optional(),
                })
            )
            .max(12),
        shown: z.array(Prose).max(16).optional(),
        contrast: z.tuple([Prose, Prose]).optional(),
        revising: Prose.optional(),
        revision: z.strictObject({ before: Prose, after: Prose }).optional(),
    })
    .refine((study) => !!study.extended || (study.step <= 3 && study.samples.length <= 3));
export type Study = z.infer<typeof Study>;
export const State = z.strictObject({
    study: Study.optional(),
    memory: Memory.optional(),
    assisted: z.boolean().optional(),
    observations: Observations.optional(),
    example: Prose.optional(),
    shown: z.array(Material).max(8).optional(),
    v: version,
    mode: Mode,
    phase: Phase,
    topic: Prose.nullable(),
    reason: EndReason.nullable(),
    remaining: Count,
    // Fixed across failed tutor attempts, even if the presented lesson slot is retried.
    requestLimit: Count.optional(),
    finalReserve: Count.max(1),
    usage: Usage,
    last: z.strictObject({ id: Id, text: z.string().max(2000), feedback: Feedback }).nullable(),
    evidence: z.array(Evidence),
    review: z.array(Correction).max(2),
    previousSpeech: Prose,
    final: Result.nullable(),
});
export type State = z.infer<typeof State>;
export type Directive = {
    practice?: {
        criterion?: string;
        recall: string[];
        exchange?: { learner: string; partner: string }[];
        retry?: string;
        contrast?: string[];
        total: number;
    };
    skill: Skill;
    task: string;
    eligible: boolean;
    next: string | null;
    step: number;
    tries: number;
    format?: "simulation" | "training";
    experience?: string;
    difficulty?: "standard" | "challenging";
    assistance?: string;
    word?: string;
    query?: LanguageQuery;
    initiative?: boolean;
    topic: string;
    focus?: string;
    detail?: string;
};
export type Prompt = {
    mode?: Mode;
    study?: Directive;
    cafePractice?: "retry" | "resume";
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
    opening?: string;
    plan?: (state: State, topic: string, command: Command, helpText?: string) => Directive;
    assess?: (state: State, prompt: Prompt, proposal: Proposal) => void;
    check?: (prompt: Prompt, proposal: Proposal) => void;
    complete?: (state: State) => boolean;
    summary?: (state: State) => string[];
    restrict?: (state: State, command: Command) => string | undefined;
    allow: (command: Command) => readonly Action[];
    present: (
        proposal: Proposal,
        review: State["review"],
        command: Command
    ) => Pick<Proposal, "boards"> & { review: State["review"] };
}
