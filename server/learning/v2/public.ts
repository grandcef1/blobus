import { z } from "zod";

export const Mode = z.enum(["general", "grammar", "speaking", "interview"]);
export type Mode = z.infer<typeof Mode>;
export const Phase = z.enum(["Setup", "Active", "Closing", "Feedback", "Summary", "Closed"]);
export type Phase = z.infer<typeof Phase>;
export const EndReason = z.enum(["student", "limit", "natural"]);
export const version = z.literal(2);
export const Id = z.int().positive();

// Plain prose only. No markup, object delimiters, fenced blocks or protocol fragments.
export const Prose = z
    .string()
    .trim()
    .min(1)
    .max(600)
    .regex(/^[\p{L}\p{M}\p{N} .,!?¿¡…'’“”«»"()—–\-:;%]+$/u)
    .refine(
        (s) =>
            !/(?:["”]\s*:|\b(?:json|cards|correctedMessage|followUp|systemPrompt|assessment|utterance|action|javascript|script|function|eval|alert|onerror|onclick|import|require|document|window|console)\s*[:(.=]|\b(?:const|let|var|function|return)\s+\w|^(?:system|assistant|developer)\s*:)/iu.test(
                s
            )
    );

export const Command = z.discriminatedUnion("kind", [
    z.strictObject({ v: version, kind: z.literal("topic"), topic: Prose.max(100) }),
    z.strictObject({
        v: version,
        kind: z.literal("answer"),
        text: z.string().trim().min(1).max(2000),
        immediate: z.boolean().optional(),
        source: z.enum(["text", "transcript"]).default("text"),
    }),
    z.strictObject({
        v: version,
        kind: z.literal("help"),
        request: z.enum(["explain", "translate"]),
    }),
    z.strictObject({ v: version, kind: z.literal("finish") }),
]);
export type Command = z.infer<typeof Command>;
export const Feedback = z.strictObject({ answerId: Id, checked: z.boolean(), text: Prose });
export const Explanation = z.strictObject({ kind: z.literal("ExplanationBoard"), text: Prose });
export const Comparison = z.strictObject({
    kind: z.literal("ComparisonBoard"),
    left: Prose,
    right: Prose,
});
export const Correction = z.strictObject({
    kind: z.literal("CorrectionBoard"),
    quote: Prose,
    suggestion: Prose,
});
export const Retry = z.strictObject({ kind: z.literal("RetryBoard"), taskId: Id, hint: Prose });
export const Summary = z.strictObject({
    kind: z.literal("LessonSummary"),
    reason: EndReason,
    review: z.array(Correction).max(2),
    checkedAnswers: z.int().nonnegative().optional(),
});
export const Board = z.discriminatedUnion("kind", [
    Explanation,
    Comparison,
    Correction,
    Retry,
    Summary,
]);
export type Board = z.infer<typeof Board>;
export const Stage = z
    .strictObject({ v: version, boards: z.array(Board).max(2) })
    .refine(
        ({ boards }) =>
            boards.length < 2 ||
            (boards[0].kind === "CorrectionBoard" && boards[1].kind === "RetryBoard")
    );
export const Result = z.strictObject({
    v: version,
    mode: Mode,
    phase: Phase,
    speech: Prose,
    feedback: Feedback.nullable(),
    stage: Stage,
});
export type Result = z.infer<typeof Result>;
