import { describe, expect, it } from "vitest";
import { isStageTurnDto } from "./contract";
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
