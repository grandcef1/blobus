// ARCHITECT: викторина «собери предложение»: слова перемешаны, ученик набирает их в верхнюю строку нажатиями,
// а нажатие по слову в строке возвращает его назад. Проверка — по собранной строке на клиенте.
// ARCHITECT: обратная связь верного ответа — bloom на строке ответа и мягкий сигнал; промах объясняет строка.
// ARCHITECT: собранное предложение отделено волосяной линией, а не поверхностью; токены — матовые строки,
// управление — «Сбросить» и «Проверить».

import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CorrectBloom } from "@/components/lesson-stage/CorrectBloom";
import { playSound } from "@/lib/sounds";
import { cn } from "@/lib/utils";
import { QuizFeedback } from "./QuizFeedback";
import { normalizeAnswer } from "./quizCheck";

interface QuizWordOrderProps {
    readonly words: readonly string[];
    readonly answer: string;
    /** Исход первой проверки: повторение словаря по нему двигает шаг Лейтнера. */
    readonly onOutcome?: (correct: boolean) => void;
    /** Собранное предложение: уходит со следующим сообщением, верность сверяет сервер. */
    readonly onAnswer?: (answer: string) => void;
    readonly serverControlled?: boolean;
    readonly disabled?: boolean;
}

/** Слово с постоянным id: одинаковые слова не склеиваются, а порядок нажатий читается однозначно. */
interface Token {
    readonly id: number;
    readonly text: string;
}

type WordOrderResult = "correct" | "wrong" | null;

// ARCHITECT: перемешивание — один раз при монтировании карточки: порядок из ответа модели выдавал бы готовое
// предложение, а пересборка при каждом нажатии дёргала бы слова с места.
function shuffle(tokens: readonly Token[]): Token[] {
    const mixed = [...tokens];

    for (let index = mixed.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        const current = mixed[index];
        const other = mixed[swap];

        if (current === undefined || other === undefined) continue;

        mixed[index] = other;
        mixed[swap] = current;
    }

    return mixed;
}

const OPTION_ROW =
    "flex min-h-11 w-full items-center gap-3 rounded-xl border border-white/5 bg-transparent px-4 text-left text-sm text-[#f0f0f5]/80 transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";
const CHIP = cn(OPTION_ROW, "w-auto px-3");
const FLAT_ACTION =
    "min-h-11 rounded-xl bg-[#f0f0f5] px-4 text-sm font-medium text-black transition-colors hover:bg-[#f0f0f5]/90 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-[#f0f0f5]/20";
const HAIRLINE = "border-t border-white/5";

export function QuizWordOrder({
    words,
    answer,
    onOutcome,
    onAnswer,
    serverControlled = false,
    disabled = false,
}: QuizWordOrderProps) {
    const { t } = useTranslation("chat");
    const [pool, setPool] = useState<Token[]>(() =>
        shuffle(words.map((text, id) => ({ id, text })))
    );
    const [picked, setPicked] = useState<Token[]>([]);
    const [result, setResult] = useState<WordOrderResult>(null);
    const isSolved = result === "correct";
    const remaining = useRef<HTMLDivElement>(null);
    const submit = useRef<HTMLButtonElement>(null);
    const refocus = useRef(false);

    // Moving a word unmounts the focused button. Keep keyboard navigation
    // among the remaining choices and finish on Check, without taking touch focus.
    const move = (detail: number, update: () => void) => {
        refocus.current = serverControlled && detail === 0;
        update();
    };
    useLayoutEffect(() => {
        if (!refocus.current) return;
        refocus.current = false;
        (remaining.current?.querySelector("button") ?? submit.current)?.focus();
    }, [pool]);

    const pick = (token: Token): void => {
        if (isSolved || disabled) return;

        setPool((previous) => previous.filter((item) => item.id !== token.id));
        setPicked((previous) => [...previous, token]);
    };

    const drop = (token: Token): void => {
        if (isSolved || disabled) return;

        setPool((previous) => [...previous, token]);
        setPicked((previous) => previous.filter((item) => item.id !== token.id));
    };

    // ARCHITECT: сброс возвращает все собранные слова в пул и снимает результат — начать сборку заново.
    const reset = (): void => {
        if (picked.length === 0 || isSolved || disabled) return;

        setPool((previous) => [...previous, ...picked]);
        setPicked([]);
        setResult(null);
    };

    const check = (): void => {
        if (picked.length === 0 || isSolved || disabled) return;

        const sentence = picked.map((token) => token.text).join(" ");
        if (serverControlled) {
            onAnswer?.(sentence);
            return;
        }
        const outcome = normalizeAnswer(sentence) === normalizeAnswer(answer) ? "correct" : "wrong";

        // ARCHITECT: исход сообщается только по первой проверке: повторная сборка после промаха — это уже
        // попытка выучить ответ, а не чистый результат повторения. Серверу уходит последняя сборка (§16.2).
        if (result === null) onOutcome?.(outcome === "correct");

        onAnswer?.(sentence);
        setResult(outcome);
        playSound(outcome);
    };

    return (
        <div className="relative flex flex-col gap-3">
            <div
                className={cn(
                    "relative flex min-h-11 flex-wrap items-center gap-2",
                    HAIRLINE,
                    "mt-3 pt-3"
                )}
                role="group"
                aria-label={t("card.orderLabel")}
                aria-live={serverControlled ? "polite" : undefined}
            >
                {/* ARCHITECT: bloom играет по собранному верному предложению: строка ответа relative. */}
                <CorrectBloom active={isSolved} />

                {picked.length === 0 ? (
                    <span
                        className={
                            serverControlled
                                ? "text-sm text-[#f0f0f5]/75"
                                : "text-xs text-[#f0f0f5]/25"
                        }
                    >
                        {t("card.orderHint")}
                    </span>
                ) : (
                    picked.map((token) => (
                        <button
                            key={token.id}
                            type="button"
                            onClick={(event) => move(event.detail, () => drop(token))}
                            disabled={isSolved || disabled}
                            className={CHIP}
                        >
                            {token.text}
                        </button>
                    ))
                )}
            </div>

            <div ref={remaining} className="flex flex-wrap items-center gap-2">
                {pool.map((token) => (
                    <button
                        key={token.id}
                        type="button"
                        onClick={(event) => move(event.detail, () => pick(token))}
                        disabled={isSolved || disabled}
                        className={CHIP}
                    >
                        {token.text}
                    </button>
                ))}
            </div>

            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={(event) => move(event.detail, reset)}
                    disabled={picked.length === 0 || isSolved || disabled}
                    className={CHIP}
                >
                    {t("card.reset")}
                </button>
                <button
                    ref={submit}
                    type="button"
                    onClick={check}
                    disabled={picked.length === 0 || isSolved || disabled}
                    className={cn(FLAT_ACTION, "flex-1")}
                >
                    {t("card.check")}
                </button>
            </div>

            <QuizFeedback
                text={
                    result === null
                        ? ""
                        : result === "correct"
                          ? t("card.correct")
                          : t("quiz.incorrect")
                }
                onRetry={result === "wrong" ? () => setResult(null) : undefined}
            />
        </div>
    );
}
