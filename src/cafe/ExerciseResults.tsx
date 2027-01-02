import { useId } from "react";
import type { ExerciseResult } from "../../server/learning/v2/cafe-public";
import type { Labels } from "./copy";

interface ExerciseResultsProps {
    entries?: readonly ExerciseResult[];
    t: Labels;
}

export function ExerciseResults({ entries = [], t }: ExerciseResultsProps) {
    const heading = useId();
    const results = [...new Map(entries.map((entry) => [entry.id, entry])).values()];
    if (!results.length) return null;
    return (
        <section className="review-exercises" aria-labelledby={heading}>
            <h2 id={heading}>{t.exerciseResults}</h2>
            {results.map((entry) => (
                <p key={entry.id} data-exercise-result={entry.id}>
                    {
                        t[
                            entry.type === "choice"
                                ? "choiceExercise"
                                : entry.type === "gap-fill"
                                  ? "gapExercise"
                                  : "orderExercise"
                        ]
                    }
                    :{" "}
                    {entry.status === "skipped"
                        ? t.exerciseSkipped
                        : entry.assisted || entry.attempts > 1
                          ? t.exerciseAssisted
                          : t.exercisePractised}
                    {" · "}
                    {t.exerciseAttempts}: {entry.attempts}
                    {entry.status === "correct" && entry.transferred && (
                        <>
                            {" · "}
                            {t.exerciseTransferred}
                        </>
                    )}
                </p>
            ))}
            {results.some((entry) => entry.status === "correct" && !entry.transferred) && (
                <p>{t.exerciseUnconfirmed}</p>
            )}
        </section>
    );
}
