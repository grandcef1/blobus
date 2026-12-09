import { describe, expect, it } from "vitest";

import type { ChatLessonPlan, ChatOpening } from "@/api/chat";
import { isStageDto } from "./contract";
import { buildInitialStage } from "./initialStage";

const PLAN: ChatLessonPlan = {
    goal: "Practice past simple",
    rule: "Past Simple",
    step: 0,
    total: 6,
    wordsDone: 2,
    wordsTotal: 5,
    completed: false,
    closed: false,
    stage: "S2",
};

const OPENING: ChatOpening = {
    tutorId: "miya",
    mode: "Разговор",
    goal: "Practice past simple",
    rule: "Past Simple",
    scene: "аэропорт: стойка регистрации, задержанный рейс",
    task: "I usually ___.",
    example: "I usually walk to work.",
    translation: "Обычно я хожу на работу пешком.",
    traits: ["отзывчивая", "мягкая", "замечает мелочи"],
};

describe("buildInitialStage", () => {
    const input = { plan: PLAN, opening: OPENING, messagesLeft: 12 };

    it("returns a valid server stage", () => {
        expect(isStageDto(buildInitialStage(input))).toBe(true);
    });

    it("cards пуст на старте, ожидание — текст, событие — приветствие", () => {
        const stage = buildInitialStage(input);

        expect(stage.tutorEvent).toBe("greeting");
        expect(stage.expects).toBe("text");
        expect(stage.annotation).toBeNull();
        expect(stage.cards).toEqual([]);
    });

    it("has no cards when the opening carries no task", () => {
        const stage = buildInitialStage({
            ...input,
            opening: { ...OPENING, task: "" },
        });

        expect(stage.cards).toEqual([]);
        expect(isStageDto(stage)).toBe(true);
    });

    it("starts progress at zero completion and carries server counts", () => {
        const stage = buildInitialStage(input);

        expect(stage.progress.completion).toBe(0);
        expect(stage.progress.goal).toBe(PLAN.goal);
        expect(stage.progress.rule).toBe(PLAN.rule);
        expect(stage.progress.wordsLearned).toBe(PLAN.wordsDone);
        expect(stage.progress.messagesLeft).toBe(12);
    });

    it("строит старт без карточки знакомства: сцена не пустая, карточек нет", () => {
        const stage = buildInitialStage({ plan: PLAN, messagesLeft: 12 });

        expect(isStageDto(stage)).toBe(true);
        expect(stage.tutorEvent).toBe("greeting");
        expect(stage.expects).toBe("text");
        expect(stage.cards).toEqual([]);
        expect(stage.progress.goal).toBe(PLAN.goal);
        expect(stage.progress.wordsLearned).toBe(PLAN.wordsDone);
    });

    it("opening null читается так же, как его отсутствие", () => {
        expect(buildInitialStage({ plan: PLAN, opening: null, messagesLeft: null })).toStrictEqual(
            buildInitialStage({ plan: PLAN, messagesLeft: null })
        );
    });

    it("is deterministic", () => {
        expect(buildInitialStage(input)).toStrictEqual(buildInitialStage(input));
    });
});
