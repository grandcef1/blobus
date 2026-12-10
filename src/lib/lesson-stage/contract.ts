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

// ARCHITECT: legacy StageTurnDto retained only for existing fixtures until scene cleanup; server StageDto is
// authoritative for the lesson scene.
export function isStageTurnDto(value: unknown): value is StageTurnDto {
    const parsed = StageTurnDtoSchema.safeParse(value);
    if (!parsed.success) return false;
    const data = parsed.data;
    if (!spansAreValid(data.studentAnnotation)) return false;
    if (!cardsOrderIsValid(data.cards)) return false;
    return true;
}

// ARCHITECT: ниже — точная клиентская копия серверного StageDto (server/chat/contract.ts). Сцена урока
// строится по серверной форме: клиент её только читает, поля не додумывает, верный ответ викторины не
// сериализуется до раскрытия (§16.6, §16.8). Схема строгая: неизвестное поле отклоняет кадр целиком.

export const STAGE_TUTOR_EVENTS = [
    "moderation",
    "wrap",
    "greeting",
    "reveal",
    "correction",
    "praise",
    "task",
    "hint",
    "idle",
] as const;
export type StageTutorEvent = (typeof STAGE_TUTOR_EVENTS)[number];

// ARCHITECT: серверный набор ожиданий не содержит voice — пока голос не отдаётся, схема его тоже не принимает.
export const STAGE_EXPECTS = ["none", "choice", "gap", "order", "text"] as const;
export type StageExpects = (typeof STAGE_EXPECTS)[number];

// ARCHITECT: набор статусов слов на клиенте больше не нужен: итоговая карточка несёт сводку, а не список слов
// со статусами (§ ТЗ-18). Число слов урока осталось границей прогресса и сводки.

/** Число слов урока: та же граница, что на сервере (LESSON_WORD_COUNT). */
const STAGE_WORD_COUNT = 5;

export const StageProgressSchema = z.strictObject({
    goal: z.string().min(1).max(240),
    rule: z.string().min(1).max(240),
    completion: z.number().min(0).max(1),
    wordsLearned: z.number().int().min(0).max(STAGE_WORD_COUNT),
    messagesLeft: z.number().int().min(0).nullable(),
});
export type StageProgress = z.infer<typeof StageProgressSchema>;

export const StageCorrectionCardSchema = z.strictObject({
    kind: z.literal("correction"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    fragment: z.string().min(1).max(240),
    rule: z.string().min(1).max(240),
    examples: z.array(z.string().min(1).max(240)).max(3),
});
export type StageCorrectionCard = z.infer<typeof StageCorrectionCardSchema>;

export const StageQuizOptionSchema = z.strictObject({
    id: z.string().min(1).max(8),
    text: z.string().min(1).max(240),
});
export type StageQuizOption = z.infer<typeof StageQuizOptionSchema>;

// ARCHITECT: options и answer необязательны: до раскрытия сервер шлёт карточку без верного ответа. translation
// обязателен: сервер присылает его всегда, и клиент не додумывает перевод (§ ТЗ-9).
export const StageQuizCardSchema = z.strictObject({
    kind: z.literal("quiz"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    quizType: z.enum(["choice", "gap-fill", "word-order"]),
    prompt: z.string().min(1).max(300),
    translation: z.string().max(240).nullable(),
    options: z.array(StageQuizOptionSchema).max(4).optional(),
    answer: z.string().min(1).max(300).optional(),
});
export type StageQuizCard = z.infer<typeof StageQuizCardSchema>;

export const StageWordCardSchema = z.strictObject({
    kind: z.literal("word"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    term: z.string().min(1).max(120),
    meaning: z.string().max(240),
});
export type StageWordCard = z.infer<typeof StageWordCardSchema>;

// ARCHITECT: сводка урока — топ-3 частых ошибок, употреблённые слова и счётчики; статусов слов здесь нет (§ ТЗ-18).
export const StageWrapSummarySchema = z.strictObject({
    topErrors: z
        .array(
            z.strictObject({
                rule: z.string().min(1).max(240),
                count: z.number().int().min(0).max(99),
            })
        )
        .max(3),
    producedWords: z
        .array(
            z.strictObject({
                word: z.string().min(1).max(64),
                meaning: z.string().min(1).max(240),
            })
        )
        .max(STAGE_WORD_COUNT),
    introduced: z.number().int().min(0).max(STAGE_WORD_COUNT),
    produced: z.number().int().min(0).max(STAGE_WORD_COUNT),
    turns: z.number().int().min(0).max(200),
});
export type StageWrapSummary = z.infer<typeof StageWrapSummarySchema>;

export const StageWrapCardSchema = z.strictObject({
    kind: z.literal("wrap"),
    id: z.string().min(1).max(8),
    active: z.boolean(),
    summary: StageWrapSummarySchema,
});
export type StageWrapCard = z.infer<typeof StageWrapCardSchema>;

export const StageCardSchema = z.discriminatedUnion("kind", [
    StageCorrectionCardSchema,
    StageQuizCardSchema,
    StageWordCardSchema,
    StageWrapCardSchema,
]);
export type StageCard = z.infer<typeof StageCardSchema>;

export const StageAnnotationSpanSchema = z.strictObject({
    fragment: z.string().min(1).max(240),
    correctionId: z.string().min(1).max(8),
    start: z.number().int().min(0).max(2000),
    end: z.number().int().min(0).max(2000),
});
export type StageAnnotationSpan = z.infer<typeof StageAnnotationSpanSchema>;

export const StageAnnotationSchema = z.strictObject({
    text: z.string().max(2000),
    spans: z.array(StageAnnotationSpanSchema).max(4),
});
export type StageAnnotation = z.infer<typeof StageAnnotationSchema>;

export const StageDtoSchema = z.strictObject({
    tutorEvent: z.enum(STAGE_TUTOR_EVENTS),
    expects: z.enum(STAGE_EXPECTS),
    progress: StageProgressSchema,
    cards: z.array(StageCardSchema).max(7),
    annotation: StageAnnotationSchema.nullable(),
});
export type StageDto = z.infer<typeof StageDtoSchema>;

/** Проверка серверного кадра сцены: чужая форма отклоняется целиком, поля не додумываются. */
export function isStageDto(value: unknown): value is StageDto {
    return StageDtoSchema.safeParse(value).success;
}
