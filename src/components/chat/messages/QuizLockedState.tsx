// ARCHITECT: закрытое задание: ответ уже дан, повторное прохождение невозможно (§спец. 9). Кнопок здесь нет
// вовсе, а выбранный и верный вариант показаны строками без подложек: раздел отделяет волосяная линия, цвет
// семантический и продублирован начертанием — зачёркиванием промаха и жирным верного варианта (§8.2).
// ARCHITECT: на верный ответ обе строки не дублируются: выбранное и есть верное, поэтому строка одна.

import { useTranslation } from "react-i18next";
import type { ChatQuiz, ChatQuizState } from "@/api/chat";
import { cn } from "@/lib/utils";
import { answerTextFor, correctAnswerText } from "./quizCheck";

interface QuizLockedStateProps {
    readonly quiz: ChatQuiz;
    readonly state: ChatQuizState;
}

const CARD_MUTED = "text-xs text-[#f0f0f5]/50";
const CARD_BODY = "text-sm leading-relaxed text-[#f0f0f5]/70";
const HAIRLINE = "border-t border-white/5";
const SEMANTIC_OK = "text-emerald-300/90";
const SEMANTIC_BAD = "text-red-300/90";
const SELECTED = cn(SEMANTIC_BAD, "line-through");
const CORRECT = cn(SEMANTIC_OK, "font-semibold");

export function QuizLockedState({ quiz, state }: QuizLockedStateProps) {
    const { t } = useTranslation("chat");
    const right = correctAnswerText(quiz);
    // ARCHITECT: у выбора в payload лежит id опции, а не текст: ученику показывается вариант словами.
    const selected = state.selected === null ? null : answerTextFor(quiz, state.selected);

    return (
        <div className={cn(HAIRLINE, "mt-4 flex flex-col gap-3 pt-3")} aria-live="polite">
            {!state.correct && selected !== null && (
                <div>
                    <p className={CARD_MUTED}>{t("quiz.yourAnswer")}</p>
                    <p className={cn(CARD_BODY, "mt-1")}>
                        <span className={SELECTED}>{selected}</span>
                    </p>
                </div>
            )}

            {right !== "" && (
                <div>
                    <p className={CARD_MUTED}>{t("quiz.rightAnswer")}</p>
                    <p className={cn(CARD_BODY, "mt-1")}>
                        <span className={CORRECT}>{right}</span>
                    </p>
                </div>
            )}
        </div>
    );
}
