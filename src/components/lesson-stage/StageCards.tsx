// ARCHITECT: колонка карточек — очередь одной карточки: показывается ровно один раздел, следующий появляется
// после закрытия предыдущего (ответ на задание или тихое «Понятно» у разбора). Порядок очереди фиксирован:
// разбор, задание, слово, итог; свёрнутых строк и стопки карточек больше нет.
// ARCHITECT: содержимое рисуют существующие компоненты чата тем же view-model, что RealChatView строит из
// серверного message-payload. Клик по аннотации перебивает очередь и показывает нужный разбор.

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
} from "@/api/chat";
import { CorrectionsRow } from "@/components/chat/messages/CorrectionsRow";
import { QuizRow } from "@/components/chat/messages/QuizRow";
import { VocabRow } from "@/components/chat/messages/VocabRow";
import { LessonWrapBlock } from "@/components/chat/LessonWrapBlock";
import type { StageCard, StageWrapSummary } from "@/lib/lesson-stage/contract";
import { cn } from "@/lib/utils";
import type { EnglishLevel } from "@/types/onboarding";

/** Фиксированный порядок очереди: он же порядок приоритета разделов. */
const FIXED_ORDER: readonly StageCard["kind"][] = ["correction", "quiz", "word", "wrap"];

/** Тихая текстовая кнопка карточки: «Понятно» закрывает разбор и открывает следующий раздел очереди. */
const CARD_MUTED =
    "flex min-h-11 items-center text-xs text-[#f0f0f5]/50 transition-colors hover:text-[#f0f0f5]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]/60";

/** View-model колонки: собран из серверного message-payload последнего ответа репетитора. */
export interface StageCardsModel {
    readonly corrections: readonly ChatCorrection[];
    readonly quiz: ChatQuiz | null;
    readonly quizState: ChatQuizState | null;
    readonly vocabWord: ChatVocabWord | null;
    /** Сводка урока из итоговой карточки серверной сцены: null — итога ещё нет (§ ТЗ-18). */
    readonly summary: StageWrapSummary | null;
    readonly plan: ChatLessonPlan | null;
    /** Реплика ученика: источник пары «как было — как верно» в правке. */
    readonly source: string | null;
    /** id источника очереди (serverId ответа): по его смене закрытые разборы сбрасываются. */
    readonly sourceId: string | null;
    readonly level: EnglishLevel | null;
    /** Терминальное состояние урока: блок слов финала рисуется только тогда (§16.6). */
    readonly terminal: boolean;
    /** Ответ на задание: верность сверяет сервер, обработчик приходит из страницы. */
    readonly answer: ((answer: string) => void) | undefined;
}

export interface StageCardsProps {
    readonly model: StageCardsModel;
    /** id разборов из аннотации: ими разборы размечаются, чтобы фокус нашёл нужный. */
    readonly correctionIds: readonly string[];
    /** Разбор, к которому увёл клик по аннотации: очередь показывает его, а не первый незакрытый. */
    readonly focusedCorrectionId: string | null;
    /** Ключи закрытых разборов: очередь их пропускает, пока не сменится источник хода. */
    readonly dismissedKeys: readonly string[];
    /** Разбор закрыт кнопкой «Понятно»: очередь открывает следующий раздел. */
    readonly onDismiss: (key: string) => void;
    readonly reducedMotion: boolean;
}

/** Раздел очереди: узел карточки, её вид и id разбора из аннотации. */
export interface Section {
    readonly key: string;
    readonly kind: StageCard["kind"];
    readonly correctionId: string | null;
    readonly node: ReactNode;
}

interface WrapSummaryWithReviewProps {
    readonly summary: StageWrapSummary;
    readonly plan: ChatLessonPlan | null;
}

function WrapSummaryWithReview({ summary, plan }: WrapSummaryWithReviewProps) {
    const { t } = useTranslation("chat");
    const topErrors = summary.topErrors
        .filter((error) => error.count > 0)
        .slice()
        .sort((left, right) => right.count - left.count)
        .slice(0, 2);

    return (
        <>
            <LessonWrapBlock summary={summary} plan={plan} />
            {topErrors.length > 0 && (
                <section
                    aria-label={t("wrap.rulesTitle")}
                    className="mt-3 rounded-2xl border border-white/5 bg-white/[0.02] p-4"
                >
                    <p className={CARD_MUTED}>{t("wrap.rulesTitle")}</p>
                    <ul className="mt-2 flex flex-col gap-2">
                        {topErrors.map((error) => (
                            <li
                                key={error.rule}
                                className="flex items-baseline justify-between gap-3 text-sm text-[#f0f0f5]/70"
                            >
                                <span>{error.rule}</span>
                                <span className="shrink-0 tabular-nums text-xs text-[#f0f0f5]/50">
                                    {t("wrap.ruleCount", { total: error.count })}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-3 text-xs leading-relaxed text-[#f0f0f5]/50">
                        {t("wrap.reinforcement")}
                    </p>
                </section>
            )}
        </>
    );
}

/** Разделы модели в порядке очереди: в финале рисуется только итоговая карточка. */
function sectionsFor(model: StageCardsModel, correctionIds: readonly string[]): Section[] {
    const sections: Section[] = [];
    const order: readonly StageCard["kind"][] = model.terminal ? ["wrap"] : FIXED_ORDER;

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
                if (model.terminal && model.summary !== null) {
                    sections.push({
                        key: "wrap",
                        kind: "wrap",
                        correctionId: null,
                        node: <WrapSummaryWithReview summary={model.summary} plan={model.plan} />,
                    });
                }
                break;
        }
    }

    return sections;
}

/** Задание закрыто: ответ дан или сервер раскрыл верный вариант (§спец. 9). */
function quizClosed(state: ChatQuizState | null): boolean {
    return state !== null && (state.answered || state.revealed);
}

/** Первый незакрытый раздел очереди: разбор закрывается локально, задание — ответом, слово и итог — нет. */
// ARCHITECT: очередь карточек — чистая функция рядом с компонентом: вынесена сюда по списку файлов ТЗ-14,
// поэтому fast-refresh для одного экспорта отключён точечно (файл экспортирует компонент и этот хелпер).
// eslint-disable-next-line react-refresh/only-export-components
export function firstPendingSection(
    model: StageCardsModel,
    dismissedKeys: readonly string[]
): Section | null {
    for (const section of sectionsFor(model, [])) {
        if (section.kind === "correction" && dismissedKeys.includes(section.key)) continue;
        if (section.kind === "quiz" && quizClosed(model.quizState)) continue;
        return section;
    }

    return null;
}

/**
 * Сколько закрытое верным ответом задание держится на экране: bloom отыгрывает до смены очереди (§ ТЗ-20).
 * Промах и раскрытие верного варианта очередь продвигают сразу — удержание только у верного ответа.
 */
export const BLOOM_HOLD_MS = 750;

/**
 * Удержание закрытого верным ответом задания: true — очередь ещё показывает его, bloom успевает отыграть.
 * Сброс идёт на рендере (как в CorrectBloom), таймер гасит удержание через BLOOM_HOLD_MS, а смена serverId
 * источника сбрасывает его: новый ход держит уже своё задание, а не прошлое.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useCorrectHold(model: StageCardsModel): boolean {
    const closed = model.quizState !== null && model.quizState.answered && model.quizState.correct;
    const [hold, setHold] = useState({ sourceId: model.sourceId, closed, holding: closed });

    if (hold.sourceId !== model.sourceId || hold.closed !== closed) {
        setHold({ sourceId: model.sourceId, closed, holding: closed });
    }

    const holding =
        hold.sourceId === model.sourceId && hold.closed === closed ? hold.holding : closed;

    useEffect(() => {
        if (!holding) return;

        const timer = window.setTimeout(
            () => setHold((previous) => ({ ...previous, holding: false })),
            BLOOM_HOLD_MS
        );

        return () => window.clearTimeout(timer);
    }, [holding]);

    return holding;
}

export function StageCards({
    model,
    correctionIds,
    focusedCorrectionId,
    dismissedKeys,
    onDismiss,
    reducedMotion,
}: StageCardsProps) {
    const { t } = useTranslation("chat");
    const containerRef = useRef<HTMLDivElement>(null);
    // ARCHITECT: верный ответ держит закрытое задание видимым: bloom отыгрывает до смены очереди (§ ТЗ-20).
    const holding = useCorrectHold(model);
    const sections = sectionsFor(model, correctionIds);
    const pending = firstPendingSection(model, dismissedKeys);
    const heldQuiz = holding ? sections.find((section) => section.kind === "quiz") : undefined;
    // ARCHITECT: разбор из аннотации перебивает очередь — он выводится из focusedCorrectionId, а не из порядка;
    // закрытый разбор очередь больше не показывает.
    const focused =
        focusedCorrectionId === null
            ? undefined
            : sections.find((section) => section.correctionId === focusedCorrectionId);
    const active =
        focused !== undefined && !dismissedKeys.includes(focused.key)
            ? focused
            : (heldQuiz ?? pending);
    const activeKey = active?.key ?? null;

    // ARCHITECT: прокрутка и фокус — сама обратная связь, подсветки нет; tabIndex -1 делает обёртку
    // фокусируемой, не включая её в порядок табуляции.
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
    }, [focusedCorrectionId, activeKey, reducedMotion]);

    if (active === null) return null;

    return (
        <div
            ref={containerRef}
            className="thin-scroll flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto"
        >
            <motion.div
                key={active.key}
                data-testid="stage-card"
                data-correction-id={active.correctionId ?? undefined}
                tabIndex={active.correctionId === null ? undefined : -1}
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: "easeOut" }}
            >
                {active.node}

                {/* ARCHITECT: тихое «Понятно» закрывает разбор и открывает следующий раздел очереди. */}
                {active.kind === "correction" && (
                    <button
                        type="button"
                        data-testid="stage-card-understood"
                        onClick={() => onDismiss(active.key)}
                        className={cn(CARD_MUTED, "mt-2")}
                    >
                        {t("card.understood")}
                    </button>
                )}
            </motion.div>
        </div>
    );
}
