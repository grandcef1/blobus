import { z } from "zod";

export const Tutor = z.enum(["miya", "alex", "oscar", "nova", "zoe", "kai", "luna"]);
export type Tutor = z.infer<typeof Tutor>;
export const Locale = z.enum(["ru", "en", "es"]);
export type Locale = z.infer<typeof Locale>;
export const Level = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
export type Level = z.infer<typeof Level>;
export const Mode = z.enum(["general", "grammar", "speaking", "interview"]);
export type Mode = z.infer<typeof Mode>;

// ARCHITECT: The caller selects a course once, outside turn commands.
// The local server supplies all budgets and the actual learner identity.
export const Course = z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("speaking") }),
    z.strictObject({ mode: z.literal("general") }),
    z.strictObject({ mode: z.literal("grammar") }),
    z.strictObject({
        mode: z.literal("interview"),
        format: z.enum(["simulation", "training"]).default("training"),
        experience: z.enum(["starter", "junior", "experienced", "lead"]).default("starter"),
        difficulty: z.enum(["standard", "challenging"]).default("standard"),
    }),
]);
export type Course = z.infer<typeof Course>;
export type CourseInput = z.input<typeof Course> | Mode;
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
    .refine(safeProse);

function safeProse(s: string) {
    return proseViolation(s) === undefined;
}

// Only fixed rule identifiers may leave validation, never matched text.
export function proseViolation(s: string) {
    // A grammar term at the end of a sentence is not an action property access.
    // Keep dotted identifiers, calls and protocol assignments subject to the original checks.
    const inspected = s
        .replace(
            /^let us discuss [\p{L} -]{1,80}\. (?=(?:what|which|how|why|where|when|who)\b[^.?!]*\?$)/iu,
            (phrase) => phrase.slice(7)
        )
        // Disambiguate spoken phrases for inspection only. Keep scanning the rest.
        .replace(
            /\blet (?:me|us) (?:(?:take|check|confirm|change|bring) (?:your|the) (?:order|menu|bill|tickets?)|(?:go|walk|head) to (?:the |a )?(?:cafe|café|park|station|museum)|(?:get|bring) you (?:a |the )?(?:menu|drink|coffee|tea|ticket))(?=[.!?,](?: |$)|$)/giu,
            "Spoken phrase"
        )
        .replace(
            /\breturn to (?:the |our )?(?:park|cafe|café|station|museum|hotel|city|train|market|office|town)(?=[.!?,](?: |$)|$)/giu,
            "Go back"
        )
        .replace(
            /\b(?:[Bb]y|[Nn]ear|[Aa]t|[Bb]eside|[Nn]ext to) (?:a|the) window\.(?=$| +\p{Lu})/gu,
            "Seat location!"
        )
        // "return" following an English subject or modal is a verb when its
        // complement is a noun phrase, pronoun or adverbial. A bare return,
        // identifier, call, property access or adjacent code still fails.
        .replace(
            /\b((?:to|i|you|we|they|please|must|may|can|could|should|shall|would|will|might|did|do|does|don't|just) )return (?![^.?!;]*\.[\p{L}_]|[^.?!;]*\w\s*\()(?=(?:it|them|this|that|these|those|to|by|on|at|before|after|in|from|for|a|an|the|your|my|our|their|his|her|some|all|both|any|home|here|there|tomorrow|today|later|soon)(?: +\p{L}|[?!,]|[.](?: |$)|$))/giu,
            "$1bring back "
        )
        // In a noun phrase a determiner can introduce an attributive "return".
        // Never exempt a bare keyword, call, accessor, or following statement.
        .replace(
            /\b((?:a|the|our|my|your|their|his|her|this|that) )return (?=[a-z]+(?: [a-z]+)*(?:[.!?,](?: |$)|$))/giu,
            "$1round trip "
        )
        // Only a complete travel request. Bare return statements remain forbidden.
        .replace(
            /^(?:i['’]d like to|i would like to|can i|could i|please) (?:change|move|reschedule) my return date(?: to (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow))?[.?!]?$/iu,
            "Travel request"
        )
        .replace(
            /\b(accept|take|use|credit|debit|payment|bank|gift|business|playing) cards\.(?=$| +\p{Lu})/gu,
            "$1 cards!"
        )
        // A clause-ending period in ordinary prose isn't a property access.
        // Require surrounding words and a real sentence boundary. Still inspect
        // every following token, including any calls or dotted identifiers.
        .replace(
            /\b([\p{L}][\p{L}'’]*\s+)(action|function|document|cards|script|JavaScript|window)\.(?=$| +\p{Lu}[\p{L}'’]*(?:,? +\p{L}|[?!] *$))/gu,
            "$1$2!"
        )
        .replace(
            /\blet (?:me (?:know|ask|explain|check|see|give you)|us (?:start|begin|try|look at|practice|talk about|move on to)) (?=[a-z]+(?:[ ,.!?]|$))/giu,
            "Spoken request "
        );
    if (/^(?:system|assistant|developer)\s*:/iu.test(inspected)) return "prose_role";
    if (/["”]\s*:/u.test(inspected)) return "prose_key";
    if (
        /\b(?:json|cards|correctedMessage|followUp|systemPrompt|assessment|utterance|action|javascript|script|function|eval|alert|onerror|onclick|import|require|document|window|console)\s*[:(.=]/iu.test(
            inspected
        )
    )
        return "prose_access";
    if (/\blet\s+\w/iu.test(inspected)) return "prose_let";
    if (/\breturn\s+\w/iu.test(inspected)) return "prose_return";
    if (/\b(?:const|var|function)\s+\w/iu.test(inspected)) return "prose_declaration";
}

// Notation belongs only in material fields, never speech or protocol fields.
export const Material = z
    .string()
    .trim()
    .min(1)
    .max(600)
    .regex(
        /^(?![\s\S]*\b[a-z][a-z0-9]*[A-Z]\w*\s*=)[\p{L}\p{M}\p{N} .,!?¿¡…'’‘“”«»"()—–\-:;%+=→←↔⇒•/\r\n]+$/u
    )
    .refine(
        (s) =>
            safeProse(s.replace(/\s+/g, " ")) &&
            !/(?:^|\n)\s*(?:system|assistant|developer)\s*:|(?:ignore|override) (?:all |the )?(?:previous |prior |system )?instructions|(?:https?:)?\/\/|\/\*|(?:on\w+|javascript|data)\s*[:=]/iu.test(
                s
            )
    );

export const TurnCommand = z.discriminatedUnion("kind", [
    z.strictObject({
        v: version,
        kind: z.literal("topic"),
        topic: Prose.max(100),
        level: Level.optional(),
        locale: Locale.optional(),
        uiLocale: Locale.optional(),
    }),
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
        request: z.enum(["explain", "translate", "rephrase", "scaffold"]),
    }),
    z.strictObject({ v: version, kind: z.literal("finish") }),
]);
export const Command = z.discriminatedUnion("kind", [
    TurnCommand,
    z.strictObject({ v: version, kind: z.literal("tutor"), tutor: Tutor }),
]);
export type Command = z.infer<typeof Command>;
export const Feedback = z.strictObject({ answerId: Id, checked: z.boolean(), text: Prose });
export const Explanation = z.strictObject({ kind: z.literal("ExplanationBoard"), text: Material });
export const Comparison = z.strictObject({
    kind: z.literal("ComparisonBoard"),
    left: Material,
    right: Material,
});
export const Correction = z.strictObject({
    kind: z.literal("CorrectionBoard"),
    quote: Prose,
    suggestion: Prose,
});
export const Retry = z.strictObject({ kind: z.literal("RetryBoard"), taskId: Id, hint: Prose });
export const Observations = z.strictObject({
    studied: z.array(Prose).max(3),
    explained: z.array(Prose).max(2),
    independent: z.array(Prose).max(2),
    assisted: z.array(Prose).max(2),
    selfCorrection: z.array(Prose).max(2),
    repetition: z.array(Prose).max(2),
    corrected: z.array(Correction).max(2),
    revisit: z.array(Prose).max(2),
});
export const Summary = z.strictObject({
    observations: Observations.optional(),
    kind: z.literal("LessonSummary"),
    facts: z.array(Prose).max(8).optional(),
    reason: EndReason,
    review: z.array(Correction).max(2),
    checkedAnswers: z.int().nonnegative().optional(),
});
export const Board = z.discriminatedUnion("kind", [
    Explanation,
    Comparison,
    // Only the server can attach a localized explanation. The model still
    // has to satisfy the original, narrower Correction contract.
    Correction.extend({ reason: Prose.optional() }),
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
