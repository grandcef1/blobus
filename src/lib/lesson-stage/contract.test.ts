import { describe, expect, it } from "vitest";
import { isStageDto, isStageTurnDto } from "./contract";
import {
    MOCK_TURN_IDLE,
    MOCK_TURN_GREETING,
    MOCK_TURN_TASK,
    MOCK_TURN_PRAISE,
    MOCK_TURN_CORRECTION,
    MOCK_TURN_REVEAL,
    MOCK_TURN_MODERATION,
    MOCK_TURN_WRAP_OFFER,
    MOCK_TURN_WRAP_TERMINAL,
    MOCK_TURN_HINT,
    MOCK_TURN_CHOICE,
    MOCK_TURN_WORD_ORDER,
} from "./mocks";

describe("isStageTurnDto", () => {
    it("accepts all mock fixtures", () => {
        const fixtures = [
            MOCK_TURN_IDLE,
            MOCK_TURN_GREETING,
            MOCK_TURN_TASK,
            MOCK_TURN_PRAISE,
            MOCK_TURN_CORRECTION,
            MOCK_TURN_REVEAL,
            MOCK_TURN_MODERATION,
            MOCK_TURN_WRAP_OFFER,
            MOCK_TURN_WRAP_TERMINAL,
            MOCK_TURN_HINT,
            MOCK_TURN_CHOICE,
            MOCK_TURN_WORD_ORDER,
        ];
        for (const fixture of fixtures) {
            expect(isStageTurnDto(fixture)).toBe(true);
        }
    });

    it("rejects span outside text length", () => {
        const dto = {
            ...MOCK_TURN_CORRECTION,
            studentAnnotation: {
                text: "short",
                spans: [{ start: 2, end: 10, correctionId: "c1" }],
            },
        };
        expect(isStageTurnDto(dto)).toBe(false);
    });

    it("rejects span with start >= end", () => {
        const dto = {
            ...MOCK_TURN_CORRECTION,
            studentAnnotation: {
                text: "short",
                spans: [{ start: 3, end: 3, correctionId: "c1" }],
            },
        };
        expect(isStageTurnDto(dto)).toBe(false);
    });

    it("rejects unknown enum in tutorEvent", () => {
        const dto = { ...MOCK_TURN_IDLE, tutorEvent: "unknown" };
        expect(isStageTurnDto(dto)).toBe(false);
    });

    it("rejects completion above 1", () => {
        const dto = {
            ...MOCK_TURN_IDLE,
            progress: { ...MOCK_TURN_IDLE.progress, completion: 1.1 },
        };
        expect(isStageTurnDto(dto)).toBe(false);
    });

    it("rejects empty tutorLine", () => {
        const dto = { ...MOCK_TURN_IDLE, tutorLine: "" };
        expect(isStageTurnDto(dto)).toBe(false);
    });

    it("rejects out-of-order cards", () => {
        const dto = {
            ...MOCK_TURN_IDLE,
            cards: [MOCK_TURN_WORD_ORDER.cards[0], MOCK_TURN_CORRECTION.cards[0]],
        };
        expect(isStageTurnDto(dto)).toBe(false);
    });
});

/** Валидный серверный кадр сцены: эталон формы, от которого тесты отнимают по одному признаку. */
function validStage(): Record<string, unknown> {
    return {
        tutorEvent: "task",
        expects: "gap",
        progress: {
            goal: "Practice past simple",
            rule: "Past Simple",
            completion: 0.4,
            wordsLearned: 2,
            messagesLeft: 12,
        },
        cards: [
            {
                kind: "correction",
                id: "c1",
                active: true,
                fragment: "goed",
                rule: "Past Simple",
                examples: ["I went to school."],
            },
            {
                kind: "quiz",
                id: "q1",
                active: true,
                quizType: "gap-fill",
                prompt: "Yesterday I ___.",
                translation: null,
            },
            { kind: "word", id: "w1", active: true, term: "went", meaning: "пошёл" },
            {
                kind: "wrap",
                id: "r1",
                active: false,
                summary: {
                    topErrors: [{ rule: "go → went", count: 2 }],
                    producedWords: [{ word: "went", meaning: "пошёл" }],
                    introduced: 1,
                    produced: 1,
                    turns: 6,
                },
            },
        ],
        annotation: {
            text: "I goed to school",
            spans: [{ fragment: "goed", correctionId: "c1", start: 2, end: 6 }],
        },
    };
}

describe("isStageDto", () => {
    it("accepts a valid server stage", () => {
        expect(isStageDto(validStage())).toBe(true);
    });

    it("rejects a missing required field", () => {
        const stage = validStage();
        delete stage.expects;
        expect(isStageDto(stage)).toBe(false);
    });

    it("rejects an unknown key", () => {
        expect(isStageDto({ ...validStage(), extra: 1 })).toBe(false);
    });

    it("rejects an unknown tutorEvent", () => {
        expect(isStageDto({ ...validStage(), tutorEvent: "unknown" })).toBe(false);
    });

    it("rejects an unknown card kind", () => {
        expect(
            isStageDto({ ...validStage(), cards: [{ kind: "rule", id: "r1", active: true }] })
        ).toBe(false);
    });

    it("rejects completion above 1", () => {
        const stage = validStage();
        stage.progress = { ...(stage.progress as Record<string, unknown>), completion: 1.1 };
        expect(isStageDto(stage)).toBe(false);
    });

    it("rejects an annotation span beyond the server bounds", () => {
        expect(
            isStageDto({
                ...validStage(),
                annotation: {
                    text: "short",
                    spans: [{ fragment: "a", correctionId: "c1", start: 0, end: 5000 }],
                },
            })
        ).toBe(false);
    });
});
