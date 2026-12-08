// ARCHITECT: колонка карточек — не карточка: обычный скроллируемый контейнер gap-6. Содержимое рисуют
// существующие компоненты чата тем же view-model, что RealChatView строит из серверного message-payload.
// ARCHITECT: развёрнута одна карточка (с active с сервера, иначе первая), остальные — строка с заголовком и
// разворотом по клику; порядок секций фиксирован: исправление, задание, слово, итог.

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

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

/** Фиксированный порядок секций: он же порядок серверного buildStage. */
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
    /** Развёрнутая карточка с сервера (active у stage.cards); null — разворачивается первая. */
    readonly activeKind: StageCard["kind"] | null;
    /** id разборов из аннотации: ими разборы размечаются, чтобы фокус нашёл нужный. */
    readonly correctionIds: readonly string[];
    /** Разбор, к которому увёл клик по аннотации: колонка разворачивает, прокручивает и фокусирует его. */
    readonly focusedCorrectionId: string | null;
    readonly reducedMotion: boolean;
}

/** Секция колонки: узел карточки, её вид и id разбора из аннотации. */
interface Section {
    readonly key: string;
    readonly kind: StageCard["kind"];
    readonly correctionId: string | null;
    readonly node: ReactNode;
}

/** Свёрнутая карточка: одна строка с заголовком, разворот по клику. */
const COLLAPSED_ROW =
    "flex min-h-11 w-full items-center rounded-2xl border border-white/5 bg-white/[0.02] px-5 py-3 text-left text-sm text-[#f0f0f5]/70 transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";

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
                        kind: "correction",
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
                        kind: "quiz",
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
                        kind: "word",
                        correctionId: null,
                        node: <VocabRow word={model.vocabWord} />,
                    });
                break;
            case "wrap":
                if (model.terminal && model.words.length > 0)
                    sections.push({
                        key: "wrap",
                        kind: "wrap",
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
    activeKind,
    correctionIds,
    focusedCorrectionId,
    reducedMotion,
}: StageCardsProps) {
    const { t } = useTranslation("chat");
    const { t: tCommon } = useTranslation("common");
    // ARCHITECT: в финале рендерится только итоговая карточка: порядок и логика остальных состояний не меняются.
    const order: readonly StageCard["kind"][] = model.terminal
        ? ["wrap"]
        : requestedOrder.length > 0
          ? requestedOrder
          : FIXED_ORDER;
    const sections = sectionsFor(model, order, correctionIds);
    const containerRef = useRef<HTMLDivElement>(null);
    const [expandedKey, setExpandedKey] = useState<string | null>(null);
    const focusedSection = sections.find((section) => section.correctionId === focusedCorrectionId);
    const defaultSection = sections.find((section) => section.kind === activeKind) ?? sections[0];
    const expanded = expandedKey ?? focusedSection?.key ?? defaultSection?.key ?? null;

    // ARCHITECT: разбор из аннотации разворачивается без состояния — он выводится из focusedCorrectionId, а
    // клик по строке лишь перебивает выбор. Прокрутка и фокус — сама обратная связь, подсветки нет.
    // tabIndex -1 делает обёртку фокусируемой, не включая её в порядок табуляции.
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
    }, [focusedCorrectionId, expanded, reducedMotion]);

    if (sections.length === 0) return null;

    const titleFor = (kind: StageCard["kind"]): string => {
        switch (kind) {
            case "correction":
                return tCommon("correction.title");
            case "quiz":
                return t("quiz.title");
            case "word":
                return t("vocabularyCard.newWord");
            case "wrap":
                return t("wrap.doneTitle");
        }
    };

    return (
        <div
            ref={containerRef}
            className="thin-scroll flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto"
        >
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
                    {section.key === expanded ? (
                        section.node
                    ) : (
                        <button
                            type="button"
                            data-testid="stage-card-collapsed"
                            onClick={() => setExpandedKey(section.key)}
                            className={COLLAPSED_ROW}
                        >
                            {titleFor(section.kind)}
                        </button>
                    )}
                </motion.div>
            ))}
        </div>
    );
}
