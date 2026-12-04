import { z } from "zod";

// ARCHITECT: вывод модели не имеет права управлять состоянием интерфейса.
// Эмоцию и состояние сцены выводит только серверное событие и UI-фаза.

export const TutorEventSchema = z.enum([
    "idle",
    "greeting",
    "task",
    "praise",
    "correction",
    "reveal",
    "moderation",
    "wrap",
    "hint",
]);
export type TutorEvent = z.infer<typeof TutorEventSchema>;

export const ExpectsSchema = z.enum(["text", "voice", "choice", "gap", "order", "none"]);
export type Expects = z.infer<typeof ExpectsSchema>;

export const CardKindSchema = z.enum(["correction", "quiz", "word", "rule", "wrap"]);
export type CardKind = z.infer<typeof CardKindSchema>;

export const QuizKindSchema = z.enum(["choice", "gap-fill", "word-order"]);
export type QuizKind = z.infer<typeof QuizKindSchema>;

export const SpanSchema = z.strictObject({
    start: z.number().int().min(0),
    end: z.number().int().min(0),
    correctionId: z.string().min(1),
});
export type Span = z.infer<typeof SpanSchema>;

export const StudentAnnotationSchema = z.strictObject({
    text: z.string().min(1),
    spans: z.array(SpanSchema).min(1),
});
export type StudentAnnotation = z.infer<typeof StudentAnnotationSchema>;

export const ProgressSchema = z.strictObject({
    goal: z.string().min(1),
    rule: z.string().nullable(),
    completion: z.number().min(0).max(1),
    wordsLearned: z.number().int().min(0),
    messagesLeft: z.number().int().min(0).nullable(),
});
export type Progress = z.infer<typeof ProgressSchema>;

export const WrapSchema = z.strictObject({
    kind: z.enum(["offer", "terminal"]),
    lines: z.array(z.string().min(1)).min(1),
    nextTopic: z.string().min(1).nullable(),
});
export type Wrap = z.infer<typeof WrapSchema>;

export const AudioSchema = z.strictObject({
    url: z.string().min(1),
    voiceId: z.string().min(1),
});
export type Audio = z.infer<typeof AudioSchema>;

export const NoticeSchema = z.strictObject({
    kind: z.enum(["quota_reset", "timeout", "error"]),
    text: z.string().min(1),
});
export type Notice = z.infer<typeof NoticeSchema>;

const QuizChoicePayloadSchema = z.strictObject({
    kind: z.literal("choice"),
    prompt: z.string().min(1),
    options: z
        .array(z.strictObject({ id: z.string().min(1), text: z.string().min(1) }))
        .min(2)
        .max(6),
    translation: z.string().min(1).nullable(),
});

const QuizGapFillPayloadSchema = z.strictObject({
    kind: z.literal("gap-fill"),
    prompt: z.string().min(1),
    gaps: z.array(z.string().min(1)),
    translation: z.string().min(1).nullable(),
});

const QuizWordOrderPayloadSchema = z.strictObject({
    kind: z.literal("word-order"),
    prompt: z.string().min(1),
    tokens: z.array(z.string().min(1)).min(2),
    translation: z.string().min(1).nullable(),
});

export const QuizPayloadSchema = z.discriminatedUnion("kind", [
    QuizChoicePayloadSchema,
    QuizGapFillPayloadSchema,
    QuizWordOrderPayloadSchema,
]);
export type QuizPayload = z.infer<typeof QuizPayloadSchema>;

export const CorrectionPayloadSchema = z.strictObject({
    original: z.string().min(1),
    corrected: z.string().min(1),
    explanation: z.string().min(1),
    ruleId: z.string().min(1),
});
export type CorrectionPayload = z.infer<typeof CorrectionPayloadSchema>;

export const WordPayloadSchema = z.strictObject({
    term: z.string().min(1),
    meaning: z.string().min(1),
    example: z.string().min(1),
});
export type WordPayload = z.infer<typeof WordPayloadSchema>;

export const RulePayloadSchema = z.strictObject({
    title: z.string().min(1),
    body: z.string().min(1),
});
export type RulePayload = z.infer<typeof RulePayloadSchema>;

export const WrapCardPayloadSchema = z.strictObject({
    lines: z.array(z.string().min(1)).min(1),
    nextTopic: z.string().min(1).nullable(),
});
export type WrapCardPayload = z.infer<typeof WrapCardPayloadSchema>;

export const CardSchema = z.discriminatedUnion("kind", [
    z.strictObject({
        id: z.string().min(1),
        kind: z.literal("correction"),
        active: z.boolean(),
        resolved: z.boolean(),
        payload: CorrectionPayloadSchema,
    }),
    z.strictObject({
        id: z.string().min(1),
        kind: z.literal("quiz"),
        active: z.boolean(),
        resolved: z.boolean(),
        payload: QuizPayloadSchema,
    }),
    z.strictObject({
        id: z.string().min(1),
        kind: z.literal("word"),
        active: z.boolean(),
        resolved: z.boolean(),
        payload: WordPayloadSchema,
    }),
    z.strictObject({
        id: z.string().min(1),
        kind: z.literal("rule"),
        active: z.boolean(),
        resolved: z.boolean(),
        payload: RulePayloadSchema,
    }),
    z.strictObject({
        id: z.string().min(1),
        kind: z.literal("wrap"),
        active: z.boolean(),
        resolved: z.boolean(),
        payload: WrapCardPayloadSchema,
    }),
]);
export type Card = z.infer<typeof CardSchema>;

export const StageTurnDtoSchema = z.strictObject({
    turnId: z.string().min(1),
    tutor: z.strictObject({ id: z.string().min(1), name: z.string().min(1) }),
    tutorLine: z.string().min(1),
    tutorEvent: TutorEventSchema,
    studentAnnotation: StudentAnnotationSchema.nullable(),
    cards: z.array(CardSchema).max(3),
    expects: ExpectsSchema,
    progress: ProgressSchema,
    wrap: WrapSchema.nullable(),
    audio: AudioSchema.nullable(),
    notices: z.array(NoticeSchema).default([]),
});
export type StageTurnDto = z.infer<typeof StageTurnDtoSchema>;

function spansAreValid(annotation: StudentAnnotation | null): boolean {
    if (annotation === null) return true;
    const textLen = annotation.text.length;
    let prevEnd = -1;
    for (const span of annotation.spans) {
        if (span.start < 0 || span.end > textLen || span.start >= span.end) return false;
        if (span.start < prevEnd) return false;
        prevEnd = span.end;
    }
    return true;
}

function cardsOrderIsValid(cards: Card[]): boolean {
    const order: CardKind[] = ["correction", "quiz", "word", "rule", "wrap"];
    let lastIdx = -1;
    for (const card of cards) {
        const idx = order.indexOf(card.kind);
        if (idx < lastIdx) return false;
        lastIdx = idx;
    }
    return true;
}

export function isStageTurnDto(value: unknown): value is StageTurnDto {
    const parsed = StageTurnDtoSchema.safeParse(value);
    if (!parsed.success) return false;
    const data = parsed.data;
    if (!spansAreValid(data.studentAnnotation)) return false;
    if (!cardsOrderIsValid(data.cards)) return false;
    return true;
}
