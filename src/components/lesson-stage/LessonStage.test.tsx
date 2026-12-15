import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { happy, idle, poseVars, surprised, unsure } from "blobatar/expression";

import type { ChatLessonPlan, ChatOpening } from "@/api/chat";
import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { ChatInput } from "@/components/chat/ChatInput";
import { LessonStage } from "@/components/lesson-stage/LessonStage";
import { BLOOM_HOLD_MS, firstPendingSection } from "@/components/lesson-stage/StageCards";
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
    summary: null,
    plan: PLAN,
    source: null,
    sourceId: "answer-1",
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

/** Финал: итоговая сводка урока — карточка wrap рисуется одна и во всю ширину сцены. */
const FINAL_CARDS: StageCardsModel = {
    ...NO_CARDS,
    terminal: true,
    summary: {
        // ARCHITECT: список сводки — все введённые слова, а не только употреблённые (ТЗ-23).
        topErrors: [{ rule: "go → went", count: 2 }],
        producedWords: [
            { word: "store", meaning: "магазин" },
            { word: "morning", meaning: "утро" },
            { word: "yesterday", meaning: "вчера" },
        ],
        introduced: 3,
        produced: 1,
        turns: 6,
    },
};

// ARCHITECT: поза выражения лежит в inline-переменных корневого svg блобатара каналами `--mo-*`; имена
// каналов берём у самого пакета (`idle.p` — тождественная поза), поэтому числа позы тест не переписывает.
const CHANNELS = Object.keys(idle.p).map((channel) => `--mo-${channel}`);

function poseOf(container: HTMLElement): Record<string, string> {
    const svg = container.querySelector<SVGSVGElement>('[data-testid="reaction-layer"] svg');
    const pose: Record<string, string> = {};

    for (const channel of CHANNELS) {
        const value = svg?.style.getPropertyValue(channel) ?? "";

        if (value !== "") pose[channel] = value;
    }

    return pose;
}

function stage(
    stageDto: StageDto,
    cards: StageCardsModel,
    tutorLine: string,
    reducedMotion = false,
    terminal = false,
    theory?: ChatOpening["theory"]
) {
    return (
        // ARCHITECT: ссылка «К словам» живёт в Router: без него Link бросил бы ошибку контекста.
        <MemoryRouter>
            <LessonStage
                stage={stageDto}
                tutor={TUTOR}
                tutorLine={tutorLine}
                theory={theory}
                theoryRule={stageDto.progress.rule}
                task={null}
                taskTranslation={null}
                cards={cards}
                isAwaiting={false}
                isLoading={false}
                reducedMotion={reducedMotion}
                visible
                terminal={terminal}
                busy={false}
                onOpenHistory={() => undefined}
                onNewLesson={() => undefined}
                onSwitchTutor={() => undefined}
            />
        </MemoryRouter>
    );
}

// ARCHITECT: jsdom не реализует Element.scrollTo, а сцена зовёт его опционально (node.scrollTo?.()): без мока
// вызов молча пропускается. Мок возвращает вызов в область проверки — сверяем сам вызов и его behavior.
const scrollToMock = vi.fn();

beforeEach(() => {
    scrollToMock.mockClear();
    Object.defineProperty(Element.prototype, "scrollTo", {
        configurable: true,
        writable: true,
        value: scrollToMock,
    });
});

describe("LessonStage", () => {
    it("показывает теорию на первом экране и убирает её со следующего хода", () => {
        const theory = {
            explanation: "Важен результат сейчас.",
            formula: "have / has + past participle",
            examples: ["I have just finished."],
        };
        const view = render(stage(NO_CARDS_STAGE, NO_CARDS, "", false, false, theory));
        expect(screen.getByText(theory.explanation)).toBeVisible();
        view.rerender(stage(NO_CARDS_STAGE, NO_CARDS, "Next task."));
        expect(screen.queryByText(theory.explanation)).toBeNull();
    });
    it("рендерит реплику в aria-live регионе", () => {
        render(stage(NO_CARDS_STAGE, NO_CARDS, "Hello there"));

        expect(screen.getByText("Hello there").closest('[aria-live="polite"]')).not.toBeNull();
    });

    it("реплика читается ритмом строк: первая основная, следующие тише, пустые пропущены", () => {
        const { container } = render(stage(NO_CARDS_STAGE, NO_CARDS, "First line\n\nSecond line"));
        const lines = container.querySelectorAll('[aria-live="polite"] p');

        expect(lines).toHaveLength(2);
        // Первая строка — реакция, основная; вторая (задание/перевод) тише и с отступом сверху.
        expect(lines[0]?.className).toContain("text-[#f0f0f5]/90");
        expect(lines[0]?.className).not.toContain("mt-2");
        expect(lines[1]?.className).toContain("mt-2");
        expect(lines[1]?.className).toContain("text-[#f0f0f5]/60");
    });

    it("колонка появляется при непустом stage.cards независимо от active", () => {
        const { container } = render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        // Очередь показывает ровно один раздел: разбор идёт первым, задание ждёт его закрытия.
        expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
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

    it("очередь: «Понятно» закрывает разбор и открывает задание", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        // Сначала показан разбор: поля ответа задания ещё нет, карточка ровно одна.
        expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
        expect(screen.queryByRole("textbox")).toBeNull();

        expect(screen.queryByText("Попробуй выполнить упражнение.")).toBeNull();
        fireEvent.click(screen.getByTestId("stage-card-understood"));

        // Разбор закрыт — очередь открыла задание; карточка по-прежнему одна.
        expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
        expect(screen.getByText("Попробуй выполнить упражнение.")).toBeInTheDocument();
        expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("верный ответ держит карточку удержания и закрывает очередь после BLOOM_HOLD_MS", () => {
        vi.useFakeTimers();

        try {
            const { container } = render(
                stage(
                    TWO_CARDS_STAGE,
                    {
                        ...WITH_TWO_CARDS,
                        corrections: [],
                        quizState: {
                            answered: true,
                            selected: "went",
                            correct: true,
                            revealed: false,
                        },
                    },
                    "Fix it"
                )
            );

            // Верный ответ держит карточку видимой: bloom отыгрывает до смены очереди.
            expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
            expect(container.querySelector('[class*="lg:grid-cols-3"]')).not.toBeNull();

            act(() => {
                vi.advanceTimersByTime(BLOOM_HOLD_MS);
            });

            // Удержание истекло — очередь закрыта: карточка и колонка исчезли.
            expect(screen.queryAllByTestId("stage-card")).toHaveLength(0);
            expect(container.querySelector('[class*="lg:grid-cols-3"]')).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it("смена источника сбрасывает закрытые разборы", () => {
        const { rerender } = render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        fireEvent.click(screen.getByTestId("stage-card-understood"));
        expect(screen.getByRole("textbox")).toBeInTheDocument();

        // Новый ход (другой serverId): разбор снова первый в очереди.
        rerender(stage(TWO_CARDS_STAGE, { ...WITH_TWO_CARDS, sourceId: "answer-2" }, "Fix it"));

        expect(screen.queryByRole("textbox")).toBeNull();
        expect(screen.getByTestId("stage-card-understood")).toBeInTheDocument();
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

    it("новая реплика плавно скроллит сцену вниз", () => {
        const { rerender } = render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "First reply"));

        // Вход в чат сцену не прокручивает: первый кадр только запоминается.
        expect(scrollToMock).not.toHaveBeenCalled();

        rerender(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Another reply"));

        expect(scrollToMock).toHaveBeenCalledWith({
            top: expect.any(Number),
            behavior: "smooth",
        });
    });

    it("reduced-motion скроллит сцену мгновенно", () => {
        const { rerender } = render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "First reply", true));

        scrollToMock.mockClear();
        rerender(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Instant scroll", true));

        expect(scrollToMock).toHaveBeenCalledWith({
            top: expect.any(Number),
            behavior: "auto",
        });
    });

    it("isLoading показывает персонажа вместо скелетона", () => {
        const { container } = render(
            <LessonStage
                stage={null}
                tutor={TUTOR}
                tutorLine=""
                task={null}
                taskTranslation={null}
                cards={NO_CARDS}
                isAwaiting={false}
                isLoading
                reducedMotion={false}
                visible
                terminal={false}
                busy={false}
                onOpenHistory={() => undefined}
                onNewLesson={() => undefined}
                onSwitchTutor={() => undefined}
            />
        );

        expect(screen.getByRole("img")).toBeInTheDocument();
        expect(container.querySelector('[data-testid="stage-skeleton"]')).toBeNull();
    });

    it("финал: карточка итога и действия конца урока стоят в правой колонке", () => {
        render(stage(STAGE, FINAL_CARDS, "That is the lesson", false, true));

        const column = screen.getByTestId("stage-cards-column");

        expect(screen.getAllByTestId("stage-card")).toHaveLength(1);
        expect(column).toBeInTheDocument();
        expect(column).toContainElement(screen.getByTestId("stage-new-lesson-button"));
        expect(column).toContainElement(screen.getByTestId("stage-tutor-switch-button"));
    });

    it("финал мягкий: «Закрепить» нет, есть «К словам» и строка «Продолжим завтра»", () => {
        render(stage(STAGE, FINAL_CARDS, "That is the lesson", false, true));

        // ARCHITECT: продление урока убрано: в финале нет кнопки «Закрепить», а тихий переход к словам
        // ведёт в словарь ученика (ТЗ-23).
        expect(screen.queryByRole("button", { name: "Закрепить" })).toBeNull();
        expect(screen.getByText("Урок завершён. Продолжим завтра")).toBeInTheDocument();

        const vocabulary = screen.getByTestId("stage-vocabulary-link");

        expect(vocabulary).toHaveTextContent("К словам");
        expect(vocabulary).toHaveAttribute("href", "/app/vocabulary");
        expect(screen.getByTestId("stage-cards-column")).toContainElement(vocabulary);
    });

    it("сводка финала показывает введённые слова и закрепляет два частых правила со счётчиками", () => {
        render(stage(STAGE, FINAL_CARDS, "That is the lesson", false, true));

        expect(screen.getByText("store")).toBeInTheDocument();
        expect(screen.getByText("morning")).toBeInTheDocument();
        expect(screen.getByText("yesterday")).toBeInTheDocument();
        expect(screen.getByText("Введено 3 · употреблено 1")).toBeInTheDocument();
        expect(screen.queryByText("Частые ошибки")).toBeNull();
        expect(screen.getByText("Повторить")).toBeInTheDocument();
        expect(screen.getByText("go → went")).toBeInTheDocument();
        expect(screen.getByText("Ошибок — 2")).toBeInTheDocument();
        expect(screen.getByText("Закрепи правило: составь с ним фразу.")).toBeInTheDocument();
    });

    it("в блоке закрепления показывает только два значимых правила в порядке частоты", () => {
        const cards: StageCardsModel = {
            ...FINAL_CARDS,
            summary: {
                ...FINAL_CARDS.summary!,
                topErrors: [
                    { rule: "first", count: 1 },
                    { rule: "second", count: 4 },
                    { rule: "zero", count: 0 },
                ],
            },
        };

        render(stage(STAGE, cards, "That is the lesson", false, true));

        expect(screen.getByText("second")).toBeInTheDocument();
        expect(screen.getByText("Ошибок — 4")).toBeInTheDocument();
        expect(screen.getByText("first")).toBeInTheDocument();
        expect(screen.queryByText("zero")).toBeNull();
    });

    it("полоса прогресса: точка текущего шага и флажок конца трека", () => {
        render(stage(STAGE, FINAL_CARDS, "That is the lesson", false, true));

        // ARCHITECT: индикатор — progressbar с подписью, а флажок внутри него декоративен (ТЗ-23).
        const progress = screen.getByRole("progressbar", { name: "Прогресс урока" });

        expect(progress).toBeInTheDocument();
        expect(progress).toHaveAttribute("aria-valuenow", "0");
        expect(progress).toContainElement(screen.getByTestId("stage-progress-flag"));
        expect(progress).toContainElement(screen.getByTestId("stage-progress-dot"));
    });

    it("посреди урока кнопки смены репетитора нет", () => {
        render(stage(TWO_CARDS_STAGE, WITH_TWO_CARDS, "Fix it"));

        expect(screen.queryByTestId("stage-tutor-switch-button")).toBeNull();
        expect(screen.getByTestId("stage-cards-column")).toBeInTheDocument();
    });

    it("промах без раскрытия даёт состояние wrong", () => {
        const { container } = render(
            stage(
                { ...TWO_CARDS_STAGE, tutorEvent: "task" },
                {
                    ...WITH_TWO_CARDS,
                    quizState: {
                        answered: false,
                        selected: null,
                        correct: false,
                        revealed: false,
                    },
                },
                "Try once more"
            )
        );

        expect(poseOf(container)).toEqual(poseVars(unsure.p));
    });

    it("раскрытый промах сомнением уже не читается", () => {
        const { container } = render(
            stage(
                { ...TWO_CARDS_STAGE, tutorEvent: "task" },
                {
                    ...WITH_TWO_CARDS,
                    quizState: {
                        answered: true,
                        selected: "goed",
                        correct: false,
                        revealed: true,
                    },
                },
                "The right answer is went"
            )
        );

        expect(poseOf(container)).toEqual(poseVars(idle.p));
    });

    it("раскрытие даёт surprised", () => {
        const { container } = render(
            stage(
                { ...TWO_CARDS_STAGE, tutorEvent: "reveal" },
                {
                    ...WITH_TWO_CARDS,
                    quizState: {
                        answered: true,
                        selected: "goed",
                        correct: false,
                        revealed: true,
                    },
                },
                "The right answer is went"
            )
        );

        expect(poseOf(container)).toEqual(poseVars(surprised.p));
    });

    it("приветствие даёт happy", () => {
        const { container } = render(stage(STAGE, NO_CARDS, "Hi! Tell me about your morning."));

        expect(poseOf(container)).toEqual(poseVars(happy.p));
    });
});

describe("firstPendingSection", () => {
    it("возвращает первый незакрытый раздел в порядке разбор → задание → слово → итог", () => {
        expect(firstPendingSection(WITH_TWO_CARDS, [])?.kind).toBe("correction");
        expect(firstPendingSection(WITH_TWO_CARDS, ["correction-0"])?.kind).toBe("quiz");
        expect(firstPendingSection({ ...WITH_TWO_CARDS, corrections: [] }, [])?.kind).toBe("quiz");
        expect(firstPendingSection(FINAL_CARDS, [])?.kind).toBe("wrap");
        expect(firstPendingSection(NO_CARDS, [])).toBeNull();
    });

    it("слово и итог локально не закрываются", () => {
        const word = {
            ...NO_CARDS,
            vocabWord: { term: "store", translation: "магазин", context: "" },
        };

        expect(firstPendingSection(word, ["word"])?.kind).toBe("word");
    });
});
