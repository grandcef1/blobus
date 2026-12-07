// ARCHITECT: колонка карточек — не карточка: обычный скроллируемый контейнер gap-6. Содержимое рисуют
// существующие компоненты чата тем же view-model, что RealChatView уже строит из серверного message-payload;
// здесь перенесена только композиция JSX, логика викторины и обработчики не тронуты.
// ARCHITECT: панель не добавляется обёрткой — иначе получилась бы карточка в карточке (у компонентов своя
// матовая поверхность). Обёртка отвечает только за появление: opacity и translateY.

import { motion } from "framer-motion";
import type { ReactNode } from "react";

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
    readonly reducedMotion: boolean;
}

function renderSection(kind: StageCard["kind"], model: StageCardsModel): ReactNode {
    switch (kind) {
        case "correction": {
            const errors = model.corrections.filter((correction) => correction.kind === "error");
            return errors.length === 0 ? null : (
                <CorrectionsRow corrections={errors} source={model.source} level={model.level} />
            );
        }
        case "quiz":
            return model.quiz === null ? null : (
                <QuizRow quiz={model.quiz} state={model.quizState} onAnswer={model.answer} />
            );
        case "word":
            return model.vocabWord === null ? null : <VocabRow word={model.vocabWord} />;
        case "wrap":
            return model.terminal && model.words.length > 0 ? (
                <LessonWrapBlock words={model.words} plan={model.plan} />
            ) : null;
    }
}

export function StageCards({ model, order: requestedOrder, reducedMotion }: StageCardsProps) {
    const order = requestedOrder.length > 0 ? requestedOrder : FIXED_ORDER;
    const sections = order
        .map((kind) => ({ kind, node: renderSection(kind, model) }))
        .filter((section) => section.node !== null);

    if (sections.length === 0) return null;

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
            {sections.map((section, index) => (
                <motion.div
                    key={section.kind}
                    data-testid="stage-card"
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
