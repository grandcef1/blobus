// ARCHITECT: карточка задания из реального ответа: оболочка одна, а тело выбирает тип — gap-fill, choice или
// word-order; тип приходит от сервера, поэтому форма ответа всегда та же, что ждёт сервер.
// ARCHITECT: выбранный ответ уходит наверх отдельным вызовом /chat/quiz-answer: верность сверяет сервер по
// сохранённой карточке (метрики урока и статусы слов считает он, а не интерфейс, §16.2).
// ARCHITECT: закрытое задание (state.answered) телом не рисуется: показывается ответ, кнопок нет (§спец. 9).
// ARCHITECT: карточка матовая и на всю ширину колонки: подпись — предложение (CARD_LABEL), текст задания
// крупнее (CARD_TITLE); цвет в теле только семантический, цветных подложек статусов нет.

import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import type { ChatQuiz, ChatQuizState } from "@/api/chat";
import { CorrectBloom } from "@/components/lesson-stage/CorrectBloom";
import { TranslateToggle } from "@/components/lesson-stage/TranslateToggle";
import { cn } from "@/lib/utils";
import { QuizChoice } from "./QuizChoice";
import { QuizGapFill } from "./QuizGapFill";
import { QuizLockedState } from "./QuizLockedState";
import { QuizWordOrder } from "./QuizWordOrder";

interface QuizRowProps {
    readonly quiz: ChatQuiz | null;
    /** Состояние задания из payload: ответ дан — карточка заблокирована и переживает перезагрузку. */
    readonly state?: ChatQuizState | null;
    /** Выбор ученика: уходит на сервер отдельным вызовом, верность решает он. */
    readonly onAnswer?: (answer: string) => void;
}

const CARD_SHELL = "relative w-full rounded-2xl border border-white/5 bg-white/[0.02] p-5";
const CARD_LABEL = "text-xs text-[#f0f0f5]/40";
const CARD_TITLE = "text-lg font-medium leading-snug text-[#f0f0f5]";

export function QuizRow({ quiz, state = null, onAnswer }: QuizRowProps) {
    const { t } = useTranslation("chat");

    if (quiz === null) return null;

    const locked = state !== null && state.answered;
    // ARCHITECT: bloom играет только на закрытом ВЕРНОМ ответе: удержание карточки в очереди привязано к тому
    // же признаку (§ ТЗ-20), поэтому bloom и продвижение очереди не расходятся.
    const correct = state !== null && state.answered && state.correct;

    return (
        <div className={CARD_SHELL}>
            {/* ARCHITECT: bloom верного ответа ложится поверх оболочки карточки; оболочка relative. */}
            <CorrectBloom active={correct} />

            <p className={CARD_LABEL}>{t("quiz.title")}</p>
            <p className={cn(CARD_TITLE, "mt-3")}>{quiz.prompt}</p>

            {/* ARCHITECT: перевод карточки скрыт за кнопкой «Перевод», а не показан инлайном (§ ТЗ-18). */}
            {quiz.translation != null && (
                <div className="mt-1">
                    <TranslateToggle text={quiz.translation} />
                </div>
            )}

            {locked ? (
                <QuizLockedState quiz={quiz} state={state} />
            ) : (
                <Fragment key={state?.retryCount}>
                    {quiz.type === "choice" && (
                        <QuizChoice
                            options={quiz.options}
                            answerId={quiz.answerId}
                            onAnswer={onAnswer}
                        />
                    )}
                    {quiz.type === "gap-fill" && (
                        <QuizGapFill answer={quiz.answer} onAnswer={onAnswer} />
                    )}
                    {quiz.type === "word-order" && (
                        <QuizWordOrder
                            words={quiz.words}
                            answer={quiz.answer}
                            onAnswer={onAnswer}
                        />
                    )}
                </Fragment>
            )}
        </div>
    );
}
