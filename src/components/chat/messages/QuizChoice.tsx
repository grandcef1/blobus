// ARCHITECT: викторина с выбором варианта: проверка на клиенте, как и у примеров-сессий — верный ответ входит
// в карточку. Варианты — матовые строки без заливки: выбранный выделяется границей и цветом текста.
// ARCHITECT: обратная связь верного ответа — один источник: bloom на выбранном варианте и закрытое состояние
// карточки. Отдельного оверлея-поздравления нет (§ ТЗ-20); промах даёт мягкий сигнал и повтор.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChatQuizOption } from "@/api/chat";
import { CorrectBloom } from "@/components/lesson-stage/CorrectBloom";
import { playSound } from "@/lib/sounds";
import { cn } from "@/lib/utils";
import { LETTERS_KEYS } from "./quizConstants";
import { QuizFeedback } from "./QuizFeedback";

interface QuizChoiceProps {
    readonly options: readonly ChatQuizOption[];
    readonly answerId: string;
    /** Исход первой проверки: повторение словаря по нему двигает шаг Лейтнера. */
    readonly onOutcome?: (correct: boolean) => void;
    /** Выбранный вариант: уходит со следующим сообщением, верность сверяет сервер. */
    readonly onAnswer?: (answer: string) => void;
    readonly serverControlled?: boolean;
    readonly disabled?: boolean;
}

const OPTION_ROW =
    "relative flex min-h-11 w-full items-center gap-3 rounded-xl border border-white/5 bg-transparent px-4 text-left text-sm text-[#f0f0f5]/80 transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";
const OPTION_SELECTED = "border-white/25 text-[#f0f0f5]";

export function QuizChoice({
    options,
    answerId,
    onOutcome,
    onAnswer,
    serverControlled = false,
    disabled = false,
}: QuizChoiceProps) {
    const { t } = useTranslation("chat");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const isAnswered = selectedId !== null;
    const isCorrect = selectedId === answerId;

    const select = (optionId: string): void => {
        if (isAnswered || disabled) return;
        if (serverControlled) {
            onAnswer?.(optionId);
            return;
        }

        setSelectedId(optionId);
        playSound(optionId === answerId ? "correct" : "wrong");
        onOutcome?.(optionId === answerId);
        // ARCHITECT: выбор передаётся наверх всегда — повторная попытка после промаха заменит ответ, и сервер
        // сверит последний, а не первый (§16.2).
        onAnswer?.(optionId);
    };

    return (
        <div
            className="relative mt-4 flex flex-col gap-2"
            role="group"
            aria-label={t("quiz.optionsLabel")}
        >
            {options.map((option, index) => {
                const letterKey = LETTERS_KEYS[index];

                return (
                    <button
                        key={option.id}
                        type="button"
                        onClick={() => select(option.id)}
                        disabled={isAnswered || disabled}
                        className={cn(OPTION_ROW, option.id === selectedId && OPTION_SELECTED)}
                    >
                        {/* ARCHITECT: bloom играет на выбранном верном варианте: строка варианта relative. */}
                        <CorrectBloom active={option.id === selectedId && isCorrect} />

                        <span className="w-4 shrink-0 text-xs text-[#f0f0f5]/40" aria-hidden="true">
                            {letterKey ? t(letterKey) : ""}
                        </span>
                        <span className="flex-1">{option.text}</span>
                    </button>
                );
            })}

            <QuizFeedback
                text={isAnswered ? (isCorrect ? t("card.correct") : t("quiz.incorrect")) : ""}
                onRetry={isAnswered && !isCorrect ? () => setSelectedId(null) : undefined}
            />
        </div>
    );
}
