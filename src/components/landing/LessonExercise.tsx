import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QuizRow } from "@/components/chat/messages/QuizRow";
import type { TransientState } from "@/lib/lesson-stage/pose";
import type { Phase } from "./LessonStagePreview";

interface LessonExerciseProps {
    phase: Phase;
    move: (phase: Phase) => void;
    react: (state: TransientState | null) => void;
}
const question = {
    type: "choice",
    prompt: "Yesterday we ___ to the park.",
    options: ["go", "went", "gone"].map((text) => ({ id: text, text })),
    answerId: "went",
} as const;
const action =
    "inline-flex min-h-11 items-center rounded-xl px-2 text-sm text-white/65 transition-colors hover:text-white focus-visible:ring-2 active:bg-white/5";

const card = "w-full rounded-2xl border border-white/5 bg-white/[0.02] p-4 lg:p-5";
export function LessonExercise({ phase, move, react }: LessonExerciseProps) {
    const { t } = useTranslation("landing");
    const [solved, setSolved] = useState(false);
    const answer = (value: string) => {
        const correct = value === question.answerId;
        setSolved(correct);
        react(correct ? "praised" : "wrong");
    };
    return (
        <div className="flex flex-col items-center gap-1 sm:gap-2 lg:min-h-80 lg:items-start lg:justify-center">
            {phase === "correction" && (
                <>
                    <div className={card}>
                        <p className="text-xs text-white/60">{t("demo.title.correction")}</p>
                        <p lang="en" className="mt-2 text-xl font-medium">
                            <del className="text-white/55">go</del>{" "}
                            <span aria-hidden="true" className="mx-1 text-white/40">
                                →
                            </span>{" "}
                            <span className="text-emerald-300">went</span>
                        </p>
                        <p className="mt-2 text-sm leading-relaxed text-white/70">
                            {t("demo.why")}
                        </p>
                    </div>
                    <button className={action} onClick={() => move("quiz")}>
                        {t("demo.ok")}
                    </button>
                </>
            )}
            {phase === "quiz" && (
                <>
                    <QuizRow quiz={question} onAnswer={answer} />
                    {solved && (
                        <button className={action} onClick={() => move("word")}>
                            {t("demo.next")}
                        </button>
                    )}
                </>
            )}
            {phase === "word" && (
                <>
                    <div className={card}>
                        <p className="text-xs text-white/55">{t("demo.title.word")}</p>
                        <h4 lang="en" className="mt-2 text-lg font-medium">
                            screening
                        </h4>
                        <p className="mt-2 text-sm text-white/75">{t("demo.meaning")}</p>
                        <p
                            lang="en"
                            className="mt-4 border-t border-white/10 pt-3 text-sm text-white/75"
                        >
                            We went to the evening screening.
                        </p>
                    </div>
                    <button className={action} onClick={() => move("result")}>
                        {t("demo.finish")}
                    </button>
                </>
            )}
            {phase === "result" && (
                <>
                    <div className={card}>
                        <p className="text-xs text-white/60">{t("demo.title.result")}</p>
                        <h4 className="mt-2 text-lg font-medium">{t("demo.pattern")}</h4>
                        <p className="mt-2 text-sm leading-relaxed text-white/75">
                            {t("demo.review")}
                        </p>
                        <p className="mt-4 border-t border-white/10 pt-3 text-sm leading-relaxed">
                            {t("demo.practice")}
                        </p>
                    </div>
                </>
            )}
        </div>
    );
}
