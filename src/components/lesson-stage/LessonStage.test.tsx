import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ChatLessonPlan, ChatOpening } from "@/api/chat";
import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { ChatInput } from "@/components/chat/ChatInput";
import { LessonStage } from "@/components/lesson-stage/LessonStage";
import type { StageCardsModel } from "@/components/lesson-stage/StageCards";
import type { StageDto } from "@/lib/lesson-stage/contract";
import { buildInitialStage } from "@/lib/lesson-stage/initialStage";

const TUTOR = MOCK_BLOBATARS[0];

const PLAN: ChatLessonPlan = {
    goal: "Practice past simple",
    rule: "Past Simple",
    step: 0,
    total: 6,
    wordsDone: 0,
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
    scene: "аэропорт",
    task: "I usually ___.",
    example: "I usually walk to work.",
    translation: "Обычно я хожу на работу пешком.",
    traits: ["отзывчивая", "мягкая", "замечает мелочи"],
};

const STAGE: StageDto = buildInitialStage({ plan: PLAN, opening: OPENING, messagesLeft: 12 });

const NO_CARDS: StageCardsModel = {
    corrections: [],
    quiz: null,
    quizState: null,
    vocabWord: null,
    words: [],
    plan: PLAN,
    source: null,
    level: null,
    terminal: false,
    answer: undefined,
};

const WITH_CARDS: StageCardsModel = {
    ...NO_CARDS,
    corrections: [
        { fragment: "goed", rule: "Past Simple", examples: ["I went to school."], kind: "error" },
    ],
    quiz: { type: "gap-fill", prompt: "Yesterday I ___ to school.", answer: "went" },
};

/** Сцена с аннотацией ученика: серверная фраза и разбор, к которому ведёт спан. */
const ANNOTATED_STAGE: StageDto = {
    ...STAGE,
    cards: [
        {
            kind: "correction",
            id: "c1",
            active: true,
            fragment: "goed",
            rule: "Past Simple",
            examples: ["I went to school."],
        },
    ],
    annotation: {
        text: "I goed to school",
        spans: [{ fragment: "goed", correctionId: "c1", start: 2, end: 6 }],
    },
};

const WITH_CORRECTION: StageCardsModel = {
    ...NO_CARDS,
    corrections: [
        { fragment: "goed", rule: "Past Simple", examples: ["I went to school."], kind: "error" },
    ],
};

describe("LessonStage", () => {
    it("renders the tutor line in an aria-live region", () => {
        render(
            <LessonStage
                stage={STAGE}
                tutor={TUTOR}
                tutorLine="Hello there"
                cards={NO_CARDS}
                isAwaiting={false}
                isLoading={false}
                reducedMotion={false}
                visible
            />
        );

        expect(screen.getByText("Hello there").getAttribute("aria-live")).toBe("polite");
    });

    it("renders a card section per payload card and keeps the input visible", () => {
        render(
            <>
                <LessonStage
                    stage={STAGE}
                    tutor={TUTOR}
                    tutorLine="Fill the gap"
                    cards={WITH_CARDS}
                    isAwaiting={false}
                    isLoading={false}
                    reducedMotion={false}
                    visible
                />
                <ChatInput />
            </>
        );

        expect(screen.getAllByTestId("stage-card")).toHaveLength(2);
        expect(screen.getByLabelText("Поле ввода сообщения")).toBeInTheDocument();
    });

    it("renders without cards and still shows the input", () => {
        render(
            <>
                <LessonStage
                    stage={STAGE}
                    tutor={TUTOR}
                    tutorLine="Take your time"
                    cards={NO_CARDS}
                    isAwaiting={false}
                    isLoading={false}
                    reducedMotion={false}
                    visible
                />
                <ChatInput />
            </>
        );

        expect(screen.queryAllByTestId("stage-card")).toHaveLength(0);
        expect(screen.getByLabelText("Поле ввода сообщения")).toBeInTheDocument();
    });

    it("renders under reduced motion without errors", () => {
        render(
            <LessonStage
                stage={STAGE}
                tutor={TUTOR}
                tutorLine="Reduced"
                cards={WITH_CARDS}
                isAwaiting={false}
                isLoading={false}
                reducedMotion
                visible
            />
        );

        expect(screen.getByText("Reduced")).toBeInTheDocument();
    });

    it("рендерит аннотацию при наличии данных и не рендерит без них", () => {
        const { unmount } = render(
            <LessonStage
                stage={ANNOTATED_STAGE}
                tutor={TUTOR}
                tutorLine="Fix the sentence"
                cards={WITH_CORRECTION}
                isAwaiting={false}
                isLoading={false}
                reducedMotion={false}
                visible
            />
        );

        expect(screen.getByRole("button", { name: "goed" })).toBeInTheDocument();
        unmount();

        render(
            <LessonStage
                stage={STAGE}
                tutor={TUTOR}
                tutorLine="No annotation"
                cards={NO_CARDS}
                isAwaiting={false}
                isLoading={false}
                reducedMotion={false}
                visible
            />
        );

        expect(screen.queryByRole("button", { name: "goed" })).not.toBeInTheDocument();
    });

    it("клик по спану фокусирует разбор в колонке", () => {
        const { container } = render(
            <LessonStage
                stage={ANNOTATED_STAGE}
                tutor={TUTOR}
                tutorLine="Fix the sentence"
                cards={WITH_CORRECTION}
                isAwaiting={false}
                isLoading={false}
                reducedMotion={false}
                visible
            />
        );

        fireEvent.click(screen.getByRole("button", { name: "goed" }));

        const wrapper = container.querySelector('[data-correction-id="c1"]');

        expect(wrapper).not.toBeNull();
        expect(document.activeElement).toBe(wrapper);
    });
});
