import type { Board as Material, Locale } from "../../server/learning/v2/public";
import type { View, Action } from "../../server/learning/v2/cafe-public";
import type { Labels } from "./copy";

interface BoardProps {
    view: View;
    lang: Locale;
    locale: Locale;
    t: Labels;
    busy: boolean;
    send: (action: Action) => void;
}

function material(board: Material, t: Labels, locale: Locale) {
    switch (board.kind) {
        case "ExplanationBoard":
            return <div lang={locale}>{board.text}</div>;
        case "ComparisonBoard":
            return (
                <>
                    <small>{t.compare}</small>
                    <div>{board.left}</div>
                    <div>{board.right}</div>
                </>
            );
        case "CorrectionBoard":
            return (
                <>
                    <small>{t.original}</small>
                    <div lang="en">{board.quote}</div>
                    <small>{t.better}</small>
                    <strong lang="en">{board.suggestion}</strong>
                </>
            );
        case "RetryBoard":
            return (
                <>
                    <small>{t.retry}</small>
                    <div lang={locale}>{board.hint}</div>
                </>
            );
        case "LessonSummary":
            return null;
    }
}

export function Board({ view, lang, locale, t, busy, send }: BoardProps) {
    const { gap, result } = view;
    const boards = result.stage.boards.filter((b) => !gap || b.kind !== "RetryBoard");
    if (!gap && !boards.length) return null;
    return (
        <section
            className="lesson-board"
            aria-label={t.board}
            aria-live="polite"
            aria-atomic="true"
        >
            {gap && (
                <>
                    <div lang="en" className="gap-line">
                        {gap.quote.slice(0, gap.offset)}
                        <button
                            lang={lang}
                            aria-label={t.gap}
                            aria-expanded={!!gap.options}
                            disabled={busy || !!gap.options}
                            onClick={() => send({ kind: "reveal" })}
                        >
                            …
                        </button>{" "}
                        {gap.quote.slice(gap.offset)}
                    </div>
                    {gap.options && (
                        <div className="gap-options" lang="en">
                            {gap.options.map((word) => (
                                <button
                                    key={word}
                                    disabled={busy}
                                    onClick={(event) => {
                                        if (event.detail < 2) send({ kind: "choose", word });
                                    }}
                                >
                                    {word}
                                </button>
                            ))}
                        </div>
                    )}
                    {gap.message ? (
                        <p lang={locale}>{gap.message}</p>
                    ) : (
                        !gap.options && <p>{view.localGap ? t.insert : t.try}</p>
                    )}
                </>
            )}
            {boards.map((b) => (
                <div data-board={b.kind} key={b.kind}>
                    {material(b, t, locale)}
                </div>
            ))}
        </section>
    );
}
