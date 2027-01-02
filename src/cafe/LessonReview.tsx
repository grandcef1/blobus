import type { Board, Locale } from "../../server/learning/v2/public";
import type { View } from "../../server/learning/v2/cafe-public";
import type { Labels } from "./copy";
import { ExerciseResults } from "./ExerciseResults";

type Summary = Extract<Board, { kind: "LessonSummary" }>;
interface ReviewProps {
    view: View & { acceptedAnswers?: number };
    t: Labels;
    locale: Locale;
}

function unique(values: (string | undefined)[]) {
    return [...new Set(values.filter((value): value is string => !!value?.trim()))];
}

function Evidence({ label, lines }: { label: string; lines: string[] }) {
    if (!lines.length) return null;
    return (
        <div className="review-evidence">
            <h3>{label}</h3>
            {lines.map((line) => (
                <blockquote lang="en" key={line}>
                    {line}
                </blockquote>
            ))}
        </div>
    );
}

// Archived text is rendered verbatim as text nodes. Only typed fields can
// attribute an answer or a correction to this particular lesson.
export function LessonReview({ view, t, locale }: ReviewProps) {
    const board: Summary | undefined = view.result.stage.boards.find(
        (b) => b.kind === "LessonSummary"
    );
    const observations = board?.observations;
    const { examples, nextStep } = view;
    const count = view.acceptedAnswers ?? board?.checkedAnswers;
    const own = unique([examples?.independent, ...(observations?.independent ?? [])]);
    const helped = unique([examples?.assisted, ...(observations?.assisted ?? [])]);
    const edits: { before: string; after: string; reason?: string }[] = [];
    if (examples?.revision) edits.push(examples.revision);
    for (const entry of [...(observations?.corrected ?? []), ...(board?.review ?? [])]) {
        if (!edits.some((e) => e.before === entry.quote && e.after === entry.suggestion))
            edits.push({ before: entry.quote, after: entry.suggestion });
    }
    const notes = unique([...(board?.facts ?? []), ...(view.facts ?? [])]).filter(
        (line) => line !== nextStep
    );
    const other = (
        ["studied", "explained", "selfCorrection", "repetition", "revisit"] as const
    ).filter((key) => observations?.[key]?.length);
    const exercises = view.exerciseResults ?? [];
    const structured =
        own.length + helped.length + edits.length + other.length + exercises.length > 0;
    const empty = count === 0 && !structured;
    const lead = !board
        ? t.unstructured
        : empty
          ? t.empty
          : count === 1 && !structured
            ? t.short
            : t[board.reason];
    const archived = !board && view.result.speech.trim() ? [view.result.speech] : [];
    const detail = (
        <div className="review-notes" lang={locale}>
            {unique([...archived, ...notes]).map((line) => (
                <p key={line}>{line}</p>
            ))}
        </div>
    );
    return (
        <article className="lesson-review" aria-labelledby="review-title">
            <header>
                <h1 id="review-title" tabIndex={-1}>
                    {t.savedResult}
                </h1>
                <p>{lead}</p>
            </header>
            {(own.length > 0 || helped.length > 0) && (
                <section>
                    <h2>{t.success}</h2>
                    <Evidence label={t.ownWords} lines={own} />
                    <Evidence label={t.hintWords} lines={helped} />
                </section>
            )}
            {edits.length > 0 && (
                <section>
                    <h2>{t.improve}</h2>
                    {edits.map(({ before, after, reason }) => (
                        <div className="review-change" key={JSON.stringify([before, after])}>
                            <span>{t.original}</span>
                            <p lang="en">{before}</p>
                            <span>{t.better}</span>
                            <strong lang="en">{after}</strong>
                            {reason && <p lang={locale}>{reason}</p>}
                        </div>
                    ))}
                </section>
            )}
            <ExerciseResults entries={exercises} t={t} />
            {other.length > 0 && (
                <section>
                    {other.map((key) => (
                        <div key={key} className="review-other">
                            <h3>{t[key]}</h3>
                            {observations?.[key].map((line, index) => (
                                <p key={index}>{line}</p>
                            ))}
                        </div>
                    ))}
                </section>
            )}
            {(notes.length > 0 || archived.length > 0) &&
                (structured || empty ? (
                    <details>
                        <summary>{t.result}</summary>
                        {detail}
                    </details>
                ) : (
                    detail
                ))}
            {nextStep && !empty && (
                <section className="review-next">
                    <h2>{t.nextStep}</h2>
                    <p lang={locale}>{nextStep}</p>
                </section>
            )}
        </article>
    );
}
