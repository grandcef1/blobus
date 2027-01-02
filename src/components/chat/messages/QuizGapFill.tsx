// ARCHITECT: викторина с пропуском: ответ вводится в поле и проверяется кнопкой, Enter нажимает её же.
// После верного ответа поле запирается — повторять проверку незачем; после неверного доступен повтор.
// ARCHITECT: обратная связь верного ответа — bloom на поле и мягкий сигнал; промах объясняет строка разбора.
// ARCHITECT: поле и кнопка встают в строку на md и столбиком на телефоне; заливок статусов нет — промах
// объясняет строка разбора.

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CorrectBloom } from "@/components/lesson-stage/CorrectBloom";
import { playSound } from "@/lib/sounds";
import { QuizFeedback } from "./QuizFeedback";
import { normalizeAnswer } from "./quizCheck";

interface QuizGapFillProps {
    readonly answer: string;
    /** Исход первой проверки: повторение словаря по нему двигает шаг Лейтнера. */
    readonly onOutcome?: (correct: boolean) => void;
    /** Введённый ответ: уходит со следующим сообщением, верность сверяет сервер. */
    readonly onAnswer?: (answer: string) => void;
    readonly serverControlled?: boolean;
    readonly disabled?: boolean;
}

type GapFillResult = "correct" | "wrong" | null;

// ARCHITECT: пропуск однозначен только для одного короткого слова: более длинный ответ — это уже сборка
// предложения, и такую карточку сервер не выдаёт (вместо неё word-order, § ТЗ-22). Поле ограничено тем же числом.
const GAP_FILL_MAX_ANSWER = 12;

const FIELD =
    "min-h-11 w-full rounded-xl border border-white/5 bg-white/[0.02] px-4 text-base text-[#f0f0f5] placeholder:text-[#f0f0f5]/25 focus:border-white/15 focus:outline-none";
const FLAT_ACTION =
    "min-h-11 rounded-xl bg-[#f0f0f5] px-4 text-sm font-medium text-black transition-colors hover:bg-[#f0f0f5]/90 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-[#f0f0f5]/20";

export function QuizGapFill({
    answer,
    onOutcome,
    onAnswer,
    serverControlled = false,
    disabled = false,
}: QuizGapFillProps) {
    const { t } = useTranslation("chat");
    const fieldId = useId();
    const [value, setValue] = useState("");
    const [result, setResult] = useState<GapFillResult>(null);

    const check = (): void => {
        if (value.trim() === "" || result === "correct" || disabled) return;
        if (serverControlled) {
            onAnswer?.(value.trim());
            return;
        }

        const outcome = normalizeAnswer(value) === normalizeAnswer(answer) ? "correct" : "wrong";

        // ARCHITECT: исход сообщается только по первой проверке: повторный ввод после промаха — это уже попытка
        // выучить ответ, а не чистый результат повторения. Серверу уходит последний введённый вариант (§16.2).
        if (result === null) onOutcome?.(outcome === "correct");

        onAnswer?.(value);
        setResult(outcome);
        playSound(outcome);
    };

    return (
        <div className="relative mt-4 flex flex-col gap-2">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <label htmlFor={fieldId} className="sr-only">
                    {t("card.answerLabel")}
                </label>
                <div className="relative flex-1">
                    <input
                        id={fieldId}
                        value={value}
                        onChange={(event) => setValue(event.target.value)}
                        onKeyDown={(event) => {
                            if (
                                event.key !== "Enter" ||
                                event.repeat ||
                                event.nativeEvent.isComposing
                            )
                                return;

                            event.preventDefault();
                            check();
                        }}
                        placeholder={t("card.answerPlaceholder")}
                        maxLength={GAP_FILL_MAX_ANSWER}
                        disabled={result === "correct" || disabled}
                        className={FIELD}
                    />
                    {/* ARCHITECT: bloom играет по верному вводу: обёртка поля relative. */}
                    <CorrectBloom active={result === "correct"} />
                </div>
                <button
                    type="button"
                    onClick={check}
                    disabled={value.trim() === "" || result === "correct" || disabled}
                    className={FLAT_ACTION}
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
