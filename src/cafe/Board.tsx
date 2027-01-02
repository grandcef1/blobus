import { useEffect, useRef } from "react";
import type { Board as Material, Locale } from "../../server/learning/v2/public";
import type { View, Action } from "../../server/learning/v2/cafe-public";
import type { Labels } from "./copy";
import { PracticeExercise } from "./PracticeExercise";

interface BoardProps {
    view: View;
    lang: Locale;
    locale: Locale;
    t: Labels;
    busy: boolean;
    send: (action: Action) => void;
    collapsed: boolean;
    toggle: () => void;
    source: string;
}

function changed(text: string, other: string, original = false) {
    const words = text.match(/[\p{L}\p{N}'’]+|[^\p{L}\p{N}'’]+/gu) ?? [];
    const otherWords = other.match(/[\p{L}\p{N}'’]+|[^\p{L}\p{N}'’]+/gu) ?? [];
    let first = 0;
    while (first < words.length && first < otherWords.length && words[first] === otherWords[first])
        first++;
    let last = words.length;
    let otherLast = otherWords.length;
    while (last > first && otherLast > first && words[last - 1] === otherWords[otherLast - 1]) {
        last--;
        otherLast--;
    }
    const start = words.slice(0, first).join("").length;
    const end = words.slice(0, last).join("").length;
    if (start === end) return text;
    return (
        <>
            {text.slice(0, start)}
            {original ? <del>{text.slice(start, end)}</del> : <mark>{text.slice(start, end)}</mark>}
            {text.slice(end)}
        </>
    );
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
                    <div lang="en">{changed(board.quote, board.suggestion, true)}</div>
                    <small>{t.better}</small>
                    <strong lang="en">{changed(board.suggestion, board.quote)}</strong>
                    {board.reason && <p lang={locale}>{board.reason}</p>}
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

export function Board({
    view,
    lang,
    locale,
    t,
    busy,
    send,
    collapsed,
    toggle,
    source,
}: BoardProps) {
    const title = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        if (!collapsed) title.current?.focus({ preventScroll: true });
    }, [source, collapsed, view.exercise?.status, view.exercise?.attempts]);
    const { gap, result } = view;
    const boards = result.stage.boards.filter((b) => !gap || b.kind !== "RetryBoard");
    if (!gap && !boards.length && !view.exercise) return null;
    if (collapsed)
        return (
            <button type="button" className="board-reopen" onClick={toggle}>
                {t.openBoard}
            </button>
        );
    return (
        <section className="lesson-board" aria-label={t.board}>
            <header className="board-header">
                <h2 ref={title} tabIndex={-1}>
                    {t.board}
                </h2>
                <button type="button" onClick={toggle}>
                    {t.collapseBoard}
                </button>
            </header>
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
                    {view.exercise &&
                    view.exercise.status !== "ready" &&
                    b.kind === "CorrectionBoard" ? (
                        <details>
                            <summary>{t.better}</summary>
                            {material(b, t, lang)}
                        </details>
                    ) : (
                        material(b, t, locale)
                    )}
                </div>
            ))}
            {view.exercise && (
                <PracticeExercise
                    exercise={view.exercise}
                    t={t}
                    locale={locale}
                    lang={lang}
                    busy={busy}
                    send={send}
                />
            )}
        </section>
    );
}
