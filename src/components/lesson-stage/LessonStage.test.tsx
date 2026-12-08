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
const NO_CARDS_STAGE: StageDto = { ...STAGE, cards: [] };

/** Карточки без active: колонка обязана появиться по факту наличия, а не по флагу. */
const TWO_CARDS_STAGE: StageDto = {
    ...STAGE,
    cards: [
        {
            kind: "correction",
            id: "c0",
            active: false,
            fragment: "goed",
            rule: "go → went",
            examples: ["I went to school yesterday."],
        },
        {
            kind: "quiz",
            id: "quiz",
            active: false,
            quizType: "gap-fill",
            prompt: "Yesterday I ___ to the store.",
            translation: null,
        },
    ],
};

const ANNOTATED_STAGE: StageDto = {
    ...STAGE,
    cards: [
        {
            kind: "correction",
            id: "c0",
            active: true,
            fragment: "goed",
            rule: "go → went",
            examples: ["I went to school yesterday."],
        },
    ],
    annotation: {
        text: "I goed to school",
        spans: [{ fragment: "goed", correctionId: "c0", start: 2, end: 6 }],
    },
};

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

const WITH_CORRECTION: StageCardsModel = {
    ...NO_CARDS,
    corrections: [
        {
            fragment: "goed",
            rule: "go → went",
            examples: ["I went to school yesterday."],
            kind: "error",
        },
    ],
};

const WITH_TWO_CARDS: StageCardsModel = {
    ...WITH_CORRECTION,
    quiz: { type: "gap-fill", prompt: "Yesterday I ___ to the store.", answer: "went" },
};

/** Финал: итоговый блок слов — карточка wrap рисуется одна и во всю ширину сцены. */
const FINAL_CARDS: StageCardsModel = {
    ...NO_CARDS,
    terminal: true,
    words: [
        { word: "store", meaning: "магазин", status: "produced" },
        { word: "yesterday", meaning: "вчера", status: "recognized" },
    ],
};

function stage(
    stageDto: StageDto,
    cards: StageCardsModel,
    tutorLine: string,
    reducedMotion = false,
    terminal = false
) {
    return (
        <LessonStage
            stage={stageDto}
            tutor={TUTOR}
            tutorLine={tutorLine}
            cards={cards}
            isAwaiting={false}
            isLoading={false}
            reducedMotion={reducedMotion}
            visible
            terminal={terminal}
            wrapOffer={false}
            busy={false}
            onOpenHistory={() => undefined}
            onNewLesson={() => undefined}
            onConsolidate={() => undefined}
            onSwitchTutor={() => undefined}
        />
    );
}

describe("LessonStage", () => {
    it("рендерит реплику в aria-live регионе", () => {
        render(stage(NO_CARDS_STAGE, NO_CARDS, "Hello there"));

        expect(screen.getByText("Hello there").getAttribute("aria-live")).toBe("polite");
    });

    it("колонка появляется при непустом stage.cards независимо от active", () => {
        const { container } = render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        expect(screen.getAllByTestId("stage-card")).toHaveLength(2);
        expect(container.querySelector('[class*="lg:grid-cols-3"]')).not.toBeNull();
    });

    it("колонка отсутствует при пустом stage.cards и без карточек в payload", () => {
        const { container } = render(stage(NO_CARDS_STAGE, NO_CARDS, "Take your time"));

        expect(screen.queryAllByTestId("stage-card")).toHaveLength(0);
        expect(container.querySelector('[class*="lg:grid-cols-3"]')).toBeNull();
    });

    it("строка ввода видна и без карточек", () => {
        render(
            <>
                {stage(NO_CARDS_STAGE, NO_CARDS, "Take your time")}
                <ChatInput />
            </>
        );

        expect(screen.getByLabelText("Поле ввода сообщения")).toBeInTheDocument();
    });

    it("развёрнута ровно одна карточка", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        expect(screen.getAllByTestId("stage-card")).toHaveLength(2);
        expect(screen.getAllByTestId("stage-card-collapsed")).toHaveLength(1);
    });

    it("клик по свёрнутой карточке разворачивает её", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        // По умолчанию развёрнут разбор, задание свёрнуто строкой с заголовком.
        expect(screen.queryByRole("textbox")).toBeNull();

        fireEvent.click(screen.getByTestId("stage-card-collapsed"));

        expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("клик по спану аннотации фокусирует разбор в колонке", () => {
        const { container } = render(stage(ANNOTATED_STAGE, WITH_CORRECTION, "Fix it"));

        fireEvent.click(screen.getByRole("button", { name: "goed" }));

        const wrapper = container.querySelector('[data-correction-id="c0"]');

        expect(wrapper).not.toBeNull();
        expect(document.activeElement).toBe(wrapper);
    });

    it("рендерится при reducedMotion без ошибок", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Reduced", true));

        expect(screen.getByText("Reduced")).toBeInTheDocument();
    });

    it("isLoading показывает персонажа вместо скелетона", () => {
        const { container } = render(
            <LessonStage
                stage={null}
                tutor={TUTOR}
                tutorLine=""
                cards={NO_CARDS}
                isAwaiting={false}
                isLoading
                reducedMotion={false}
                visible
                terminal={false}
                wrapOffer={false}
                busy={false}
                onOpenHistory={() => undefined}
                onNewLesson={() => undefined}
                onConsolidate={() => undefined}
                onSwitchTutor={() => undefined}
            />
        );

        expect(screen.getByRole("img")).toBeInTheDocument();
        expect(container.querySelector('[data-testid="stage-skeleton"]')).toBeNull();
    });

    it("финал: одна итоговая карточка и действия конца урока, боковой колонки нет", () => {
        render(stage(STAGE, FINAL_CARDS, "That is the lesson", false, true));

        expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
        expect(screen.queryByTestId("stage-cards-column")).toBeNull();
        expect(screen.getByTestId("stage-new-lesson-button")).toBeInTheDocument();
        expect(screen.getByTestId("stage-tutor-switch-button")).toBeInTheDocument();
    });

    it("посреди урока кнопки смены репетитора нет", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        expect(screen.queryByTestId("stage-tutor-switch-button")).toBeNull();
        expect(screen.getByTestId("stage-cards-column")).toBeInTheDocument();
    });
});
