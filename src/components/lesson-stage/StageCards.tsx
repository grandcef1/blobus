// ARCHITECT: колонка карточек — не карточка: обычный скроллируемый контейнер gap-6. Содержимое рисуют
// существующие компоненты чата тем же view-model, что RealChatView уже строит из серверного message-payload;
// здесь перенесена только композиция JSX, логика викторины и обработчики не тронуты.
// ARCHITECT: панель не добавляется обёрткой — иначе получилась бы карточка в карточке (у компонентов своя
// матовая поверхность). Обёртка отвечает только за появление: opacity и translateY.

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { motion } from "framer-motion";

import type {
    ChatCorrection,
    ChatLessonPlan,
    ChatQuiz,
    ChatQuizState,
    ChatVocabWord,
    ChatWordView,
} from "@/api/chat";
import { CorrectionsRow } from "@/components/chat/messages/CorrectionsRow";
import { QuizRow } from "@/components/chat/messages/QuizRow";
import { VocabRow } from "@/components/chat/messages/VocabRow";
import { LessonWrapBlock } from "@/components/chat/LessonWrapBlock";
import type { StageCard } from "@/lib/lesson-stage/contract";
import type { EnglishLevel } from "@/types/onboarding";

/** Фксированный порядок секций: он же порядок серверного buildStage. */
const FIXED_ORDER: readonly StageCard["kind"][] = ["correction", "quiz", "word", "wrap"];

/** View-model колонки: собран из серверного message-payload последнего ответа репетитора. */
export interface StageCardsModel {
    readonly corrections: readonly ChatCorrection[];
    readonly quiz: ChatQuiz | null;
    readonly quizState: ChatQuizState | null;
    readonly vocabWord: ChatVocabWord | null;
    readonly words: readonly ChatWordView[];
    readonly plan: ChatLessonPlan | null;
    /** Реплика ученика: источник пары «как было — как верно» в правке. */
    readonly source: string | null;
    readonly level: EnglishLevel | null;
    /** Терминальное состояние урока: блок слов финала рисуется только тогда (§16.6). */
    readonly terminal: boolean;
    /** Ответ на задание: верность сверяет сервер, обработчик приходит из страницы. */
    readonly answer: ((answer: string) => void) | undefined;
}

export interface StageCardsProps {
    readonly model: StageCardsModel;
    /** Порядок секций из stage.cards; пусто — берётся фиксированный порядок. */
    readonly order: readonly StageCard["kind"][];
    /** id разборов из аннотации: ими разборы размечаются, чтобы фокус нашёл нужный. */
    readonly correctionIds: readonly string[];
    /** Разбор, к которому увёл клик по аннотации: колонка прокручивает и фокусирует его. */
    readonly focusedCorrectionId: string | null;
    readonly reducedMotion: boolean;
}

/** Секция колонки: узел карточки и id разбора, к которому её привязал серверный спан аннотации. */
interface Section {
    readonly key: string;
    readonly correctionId: string | null;
    readonly node: ReactNode;
}

function sectionsFor(
    model: StageCardsModel,
    order: readonly StageCard["kind"][],
    correctionIds: readonly string[]
): Section[] {
    const sections: Section[] = [];

    for (const kind of order) {
        switch (kind) {
            case "correction": {
                const errors = model.corrections.filter(
                    (correction) => correction.kind === "error"
                );
                errors.forEach((correction, index) => {
                    sections.push({
                        key: `correction-${index}`,
                        correctionId: correctionIds[index] ?? null,
                        node: (
                            <CorrectionsRow
                                corrections={[correction]}
                                source={model.source}
                                level={model.level}
                            />
                        ),
                    });
                });
                break;
            }
            case "quiz":
                if (model.quiz !== null)
                    sections.push({
                        key: "quiz",
                        correctionId: null,
                        node: (
                            <QuizRow
                                quiz={model.quiz}
                                state={model.quizState}
                                onAnswer={model.answer}
                            />
                        ),
                    });
                break;
            case "word":
                if (model.vocabWord !== null)
                    sections.push({
                        key: "word",
                        correctionId: null,
                        node: <VocabRow word={model.vocabWord} />,
                    });
                break;
            case "wrap":
                if (model.terminal && model.words.length > 0)
                    sections.push({
                        key: "wrap",
                        correctionId: null,
                        node: <LessonWrapBlock words={model.words} plan={model.plan} />,
                    });
                break;
        }
    }

    return sections;
}

export function StageCards({
    model,
    order: requestedOrder,
    correctionIds,
    focusedCorrectionId,
    reducedMotion,
}: StageCardsProps) {
    const order = requestedOrder.length > 0 ? requestedOrder : FIXED_ORDER;
    const sections = sectionsFor(model, order, correctionIds);
    const containerRef = useRef<HTMLDivElement>(null);

    // ARCHITECT: клик по аннотации ведёт к разбору: прокрутка и фокус — сама обратная связь, декоративной
    // подсветки нет. tabIndex -1 делает обёртку фокусируемой, не включая её в порядок табуляции.
    useEffect(() => {
        if (focusedCorrectionId === null) return;

        const node = containerRef.current?.querySelector<HTMLElement>(
            `[data-correction-id="${focusedCorrectionId}"]`
        );

        if (node === undefined || node === null) return;

        if (typeof node.scrollIntoView === "function")
            node.scrollIntoView({
                block: "nearest",
                behavior: reducedMotion ? "auto" : "smooth",
            });

        node.focus();
    }, [focusedCorrectionId, reducedMotion]);

    if (sections.length === 0) return null;

    return (
        <div ref={containerRef} className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
            {sections.map((section, index) => (
                <motion.div
                    key={section.key}
                    data-testid="stage-card"
                    data-correction-id={section.correctionId ?? undefined}
                    tabIndex={section.correctionId === null ? undefined : -1}
                    initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                        reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.28, delay: index * 0.06, ease: "easeOut" }
                    }
                >
                    {section.node}
                </motion.div>
            ))}
        </div>
    );
}
