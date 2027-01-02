import { z } from "zod";
import { Prose, type Result, type Locale, type Tutor, type Course } from "./public.ts";
// Subset of the existing quiz contract visible before the student answers.
export type ExerciseQuiz = { prompt: string } & (
    | { type: "choice"; options: { id: string; text: string }[] }
    | { type: "gap-fill" }
    | { type: "word-order"; words: string[] }
);
export const ExerciseAction = z
    .strictObject({
        kind: z.literal("exercise"),
        id: z.int().positive(),
        operation: z.enum(["start", "answer", "hint", "skip", "continue"]),
        answer: z.string().trim().min(1).max(300).optional(),
    })
    .refine((a) => (a.operation === "answer") === (a.answer !== undefined));
export type ExerciseAction = z.infer<typeof ExerciseAction>;
export type ExerciseResult = {
    id: number;
    type: ExerciseQuiz["type"];
    status: "correct" | "skipped";
    attempts: number;
    assisted: boolean;
    transferred?: boolean;
};
export type Action =
    | ExerciseAction
    | { kind: "answer"; text: string }
    | { kind: "help"; request: "translate" | "scaffold" | "explain" }
    | { kind: "tutor"; tutor: Tutor }
    | { kind: "locale"; locale: Locale }
    | { kind: "reveal" }
    | { kind: "choose"; word: string };

export const options = ["for", "to", "at"] as const;
export const missing = /^(?:i['’]d|i would) +like +(order) +a +sandwich(?:,? +please)?[.!]?$/iu;
export const missingOrder = /^(?:i['’]d|i would) +like +order +[a-z][a-z '’,-]{0,150}[.!?]?$/iu;
export const Gap = z
    .strictObject({
        quote: Prose.regex(missingOrder),
        offset: z.int().positive(),
        options: z.array(z.enum(options)).optional(),
        message: Prose.optional(),
    })
    .refine(({ quote, offset }) => quote.search(/\border\b/i) === offset);

export type View = {
    exercise?: {
        id: number;
        quiz: ExerciseQuiz;
        status: "ready" | "active" | "correct";
        attempts: number;
        assisted: boolean;
        hint?: string;
    };
    exerciseResults?: ExerciseResult[];
    practice?: {
        mode: "simulation" | "live";
        model?: "z-ai/glm-4.7" | "z-ai/glm-5.3";
        course: Course;
        task?: string;
        topic: string;
        question: string;
        independent: number;
        credits: number;
        helps: number;
        assisted: number;
        corrections: number;
        resume: string;
        attempts: number;
        accepted: boolean;
    };
    result: Result;
    tutor: Tutor;
    localGap?: true;
    gap?: z.infer<typeof Gap>;
    facts?: string[];
    nextStep?: string;
    examples?: {
        independent?: string;
        assisted?: string;
        revision?: { before: string; after: string; reason?: string };
    };
};
