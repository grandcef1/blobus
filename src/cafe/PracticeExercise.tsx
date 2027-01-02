import { useRef } from "react";
import type { Action, View } from "../../server/learning/v2/cafe-public";
import type { Locale } from "../../server/learning/v2/public";
import { QuizChoice } from "@/components/chat/messages/QuizChoice";
import { QuizGapFill } from "@/components/chat/messages/QuizGapFill";
import { QuizWordOrder } from "@/components/chat/messages/QuizWordOrder";
import type { Labels } from "./copy";

interface PracticeExerciseProps {
    exercise: NonNullable<View["exercise"]>;
    t: Labels;
    locale: Locale;
    lang: Locale;
    busy: boolean;
    send: (action: Action) => void;
}

export function PracticeExercise({ exercise, t, locale, lang, busy, send }: PracticeExerciseProps) {
    const { id, quiz, status, attempts, hint } = exercise;
    const form = useRef<HTMLDivElement>(null);
    const act = (operation: "start" | "answer" | "hint" | "skip" | "continue", answer?: string) =>
        send({ kind: "exercise", id, operation, ...(answer === undefined ? {} : { answer }) });
    const onAnswer = (answer: string) => act("answer", answer);
    return (
        <div className="practice-exercise" data-exercise={quiz.type} data-status={status}>
            {status === "ready" ? (
                <button
                    className="station-primary"
                    type="button"
                    disabled={busy}
                    onClick={() => act("start")}
                >
                    {t.applySkill}
                </button>
            ) : (
                <>
                    <h3 lang={quiz.type === "word-order" ? locale : "en"}>{quiz.prompt}</h3>
                    {status === "active" && (
                        <div key={id + "-" + attempts} ref={form}>
                            {quiz.type === "choice" && (
                                <QuizChoice
                                    options={quiz.options}
                                    answerId=""
                                    serverControlled
                                    disabled={busy}
                                    onAnswer={onAnswer}
                                />
                            )}
                            {quiz.type === "gap-fill" && (
                                <QuizGapFill
                                    answer=""
                                    serverControlled
                                    disabled={busy}
                                    onAnswer={onAnswer}
                                />
                            )}
                            {quiz.type === "word-order" && (
                                <QuizWordOrder
                                    words={quiz.words}
                                    answer=""
                                    serverControlled
                                    disabled={busy}
                                    onAnswer={onAnswer}
                                />
                            )}
                        </div>
                    )}
                    <div role="status" lang={status === "correct" ? lang : locale}>
                        {status === "correct" ? <p>{t.exerciseCorrect}</p> : hint && <p>{hint}</p>}
                    </div>
                    {status === "correct" ? (
                        <button
                            className="station-primary"
                            type="button"
                            disabled={busy}
                            onClick={() => act("continue")}
                        >
                            {t.backToConversation}
                        </button>
                    ) : (
                        <button type="button" disabled={busy} onClick={() => act("hint")}>
                            {t.scaffold}
                        </button>
                    )}
                </>
            )}
            {status === "active" && attempts > 0 && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        form.current?.querySelector<HTMLElement>("input,button")?.focus()
                    }
                >
                    {t.retry}
                </button>
            )}
            {status !== "correct" && (
                <button type="button" disabled={busy} onClick={() => act("skip")}>
                    {t.skipExercise}
                </button>
            )}
        </div>
    );
}
