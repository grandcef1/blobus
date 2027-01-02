import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
    ArrowRight,
    ArrowUp,
    CircleHelp,
    Flag,
    History,
    Languages,
    Lightbulb,
    X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ChatNotFound } from "@/components/chat/ChatNotFound";
import { useLanguageStore } from "@/store/language";
import { Identity } from "../live/Identity";
import { preview, primaryTutor } from "../live/profiles";
import { copy } from "./copy";
import { Bar } from "./Bar";
import { Board } from "./Board";
import { PracticeSetup } from "./PracticeSetup";
import { LessonReview } from "./LessonReview";
import { Replay } from "./Replay";
import { useLesson } from "./useLesson";
import "./station.css";

export function Cafe({ sessionId }: { sessionId: string }) {
    const lang = useLanguageStore((state) => state.lang);
    const change = useLanguageStore((state) => state.setLanguage);
    const {
        notice,
        lesson,
        pending,
        draft,
        write,
        send,
        missing,
        newSession,
        retryMode,
        canRetry,
        retry,
    } = useLesson(sessionId, lang);
    const t = copy[lang];
    const root = useRef<HTMLElement>(null);
    const floor = useRef<HTMLDivElement>(null);
    const notes = useRef<HTMLDialogElement>(null);
    const finish = useRef<HTMLDialogElement>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const view = lesson?.view;
    const speech = lesson?.speech;
    const course = view?.practice?.course;
    const simulation = course?.mode === "interview" && course.format === "simulation";
    const configuring = !!course && view?.result.phase === "Setup";
    const id = view?.tutor ?? "miya";
    const busy = pending !== null;
    const locked = busy || retryMode === "refresh";
    const done =
        view?.result.phase === "Closed" ||
        !!view?.result.stage.boards.some((b) => b.kind === "LessonSummary");
    const boardSource = JSON.stringify([view?.id, view?.exercise?.id, view?.result.stage.boards]);
    const [collapsedBoard, setCollapsedBoard] = useState<string>();
    const board =
        !!(view?.gap || view?.exercise || view?.result.stage.boards.length) &&
        collapsedBoard !== boardSource;
    const toggleBoard = () => {
        setCollapsedBoard(board ? boardSource : undefined);
        if (board) input.current?.focus({ preventScroll: true });
    };
    const failed = !lesson && !busy;
    const support =
        !simulation &&
        !!view?.practice?.topic &&
        !done &&
        view.result.phase !== "Closing" &&
        (!view.exercise || !board);
    const question = configuring ? t.question[course.mode] : speech?.text;
    const placeholder = configuring ? t.placeholder[course.mode] : t.answer;
    const prompt =
        view?.practice?.resume ||
        (speech?.language === "en" ? speech.text : view?.practice?.question);
    const palette = preview[primaryTutor(id)];
    const style = {
        "--scene-accent": palette[0],
        "--scene-on-accent": id === "oscar" || id === "luna" ? "#fff" : "#101012",
    } as CSSProperties;

    useLayoutEffect(() => {
        const viewport = window.visualViewport;
        const resize = () => {
            const height = viewport?.height ?? window.innerHeight;
            root.current?.style.setProperty("--screen", height + "px");
        };
        resize();
        viewport?.addEventListener("resize", resize);
        window.addEventListener("resize", resize);
        return () => {
            viewport?.removeEventListener("resize", resize);
            window.removeEventListener("resize", resize);
        };
    }, []);
    useLayoutEffect(() => {
        const element = input.current;
        if (!element) return;
        element.style.height = "auto";
        element.style.height = element.scrollHeight + "px";
    }, [draft, configuring, done, view?.id]);

    useEffect(() => {
        if (!view?.id) return;
        const area = floor.current;
        if (area) {
            area.scrollTop = 0;
            const panel = area.querySelector<HTMLElement>(".lesson-board");
            if (panel) {
                const top = panel.getBoundingClientRect().top - area.getBoundingClientRect().top;
                area.scrollTop = Math.max(
                    0,
                    Math.min(top, top + panel.offsetHeight - area.clientHeight + 8)
                );
            }
        }
        if (done)
            root.current
                ?.querySelector<HTMLElement>("#review-title")
                ?.focus({ preventScroll: true });
    }, [view?.revision, done, view?.id, board]);
    useEffect(() => {
        if (!view || locked || done || document.activeElement !== document.body) return;
        // Never summon the mobile keyboard on entry or while navigating a dialog.
        if (window.matchMedia("(pointer:fine)").matches)
            input.current?.focus({ preventScroll: true });
    }, [view, locked, done]);

    if (missing) return <ChatNotFound />;
    return (
        <section
            className="station classroom"
            aria-label={t.lesson}
            data-engine="practice-v2"
            data-tutor={id}
            style={style}
            ref={root}
            lang={lang}
            data-phase={done ? "done" : configuring ? "setup" : "active"}
            data-board-open={board}
            data-exercise-open={board && !!view?.exercise}
            data-long={(question?.length ?? 0) > 160}
        >
            <Bar
                t={t}
                lang={lang}
                change={change}
                id={id}
                notes={notes}
                title={course && t.mode[course.mode]}
                history={lesson?.history ?? []}
                exerciseResults={view?.exerciseResults}
                newSession={newSession}
                starting={busy}
                locked={locked || !view || done}
                pick={(tutor) => send({ kind: "tutor", tutor })}
            />
            <div className="station-floor" ref={floor} tabIndex={done ? 0 : undefined}>
                <div className="station-center">
                    <div className="station-figure">
                        <Identity
                            scripted
                            id={id}
                            name={t[id]}
                            state={
                                busy
                                    ? "thinking"
                                    : done
                                      ? "finished"
                                      : board
                                        ? "explaining"
                                        : "waiting"
                            }
                        />
                    </div>
                    {done && view ? (
                        <LessonReview view={view} t={t} locale={lang} />
                    ) : (
                        <>
                            {speech && speech.author !== id && (
                                <p className="station-subtitle">{t[speech.author]}</p>
                            )}
                            <h1
                                className="station-question"
                                hidden={!!view?.localGap}
                                aria-live="polite"
                                lang={configuring ? lang : (speech?.language ?? lang)}
                            >
                                {question ?? (failed ? t.Error : t.loading)}
                            </h1>
                            {view?.practice?.resume && view.practice.resume !== question && (
                                <p className="station-resume" lang="en">
                                    {view.practice.resume}
                                </p>
                            )}
                            {configuring && (
                                <PracticeSetup
                                    course={course}
                                    busy={locked}
                                    t={t}
                                    select={(c) => send(undefined, c)}
                                    start={(text) => send({ kind: "answer", text })}
                                />
                            )}
                            {view && (
                                <Board
                                    view={view}
                                    lang={lang}
                                    locale={lang}
                                    t={t}
                                    busy={locked}
                                    send={send}
                                    collapsed={!board}
                                    toggle={toggleBoard}
                                    source={boardSource}
                                />
                            )}
                            {view && !configuring && (support || prompt) && (
                                <div className="station-tools">
                                    {prompt && (
                                        <Replay
                                            id={view.id + "-" + view.revision}
                                            text={prompt}
                                            tutor={speech?.author ?? id}
                                            t={t}
                                            busy={busy}
                                        />
                                    )}
                                    {support && (
                                        <>
                                            {course?.mode !== "speaking" &&
                                                lesson.locale !== "en" && (
                                                    <button
                                                        type="button"
                                                        disabled={locked}
                                                        onClick={() =>
                                                            send({
                                                                kind: "help",
                                                                request: "translate",
                                                            })
                                                        }
                                                    >
                                                        <Languages size={17} aria-hidden />
                                                        {t.translate}
                                                    </button>
                                                )}
                                            {course?.mode !== "speaking" && (
                                                <button
                                                    type="button"
                                                    disabled={locked}
                                                    onClick={() =>
                                                        send({ kind: "help", request: "explain" })
                                                    }
                                                >
                                                    <CircleHelp size={17} aria-hidden />
                                                    {t.explain}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                id="scaffold"
                                                disabled={locked}
                                                onClick={() =>
                                                    send({ kind: "help", request: "scaffold" })
                                                }
                                            >
                                                <Lightbulb size={17} aria-hidden />
                                                {t.scaffold}
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
            <footer className="station-bottom">
                {notice && (
                    <div role="alert" className="station-notice">
                        <p>{notice}</p>
                        {canRetry && (
                            <button type="button" onClick={() => retry()}>
                                {retryMode === "refresh" ? t.refresh : t.retry}
                            </button>
                        )}
                    </div>
                )}
                {done ? (
                    <div className="station-result-actions">
                        <button
                            className="station-primary"
                            disabled={locked}
                            onClick={() => send()}
                        >
                            {t.keepGoing}
                            <ArrowRight size={18} aria-hidden />
                        </button>
                        <button
                            className="station-secondary"
                            onClick={() => notes.current?.showModal()}
                        >
                            <History size={18} aria-hidden />
                            {t.notes}
                        </button>
                    </div>
                ) : failed ? (
                    <Link className="station-secondary" to="/app/sessions">
                        {t.lessonList}
                    </Link>
                ) : (
                    <div className="station-composer">
                        <form
                            aria-busy={busy}
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (view && !locked && draft.trim())
                                    send({ kind: "answer", text: draft.trim() });
                            }}
                        >
                            <textarea
                                ref={input}
                                rows={1}
                                maxLength={600}
                                value={draft}
                                aria-label={placeholder}
                                placeholder={placeholder}
                                readOnly={locked || !view}
                                enterKeyHint="send"
                                onChange={(event) => write(event.target.value)}
                                onKeyDown={(event) => {
                                    if (
                                        event.key === "Enter" &&
                                        !event.shiftKey &&
                                        !event.nativeEvent.isComposing
                                    ) {
                                        event.preventDefault();
                                        if (!event.repeat)
                                            event.currentTarget.form?.requestSubmit();
                                    }
                                }}
                            />
                            <button
                                id="send"
                                type="submit"
                                disabled={!view || locked || !draft.trim()}
                                aria-label={configuring ? t.submitTopic : t.send}
                                title={configuring ? t.submitTopic : t.send}
                            >
                                <ArrowUp size={22} strokeWidth={2} aria-hidden />
                            </button>
                        </form>
                        <div className="station-info">
                            <span role="status">{pending === "act" ? t.Thinking : ""}</span>
                            {configuring ? (
                                <Link to="/app/sessions">{t.lessonList}</Link>
                            ) : (
                                <button
                                    type="button"
                                    id="finish-practice"
                                    aria-haspopup="dialog"
                                    disabled={!view || locked}
                                    onClick={() => finish.current?.showModal()}
                                >
                                    <Flag size={15} aria-hidden />
                                    {t.finish}
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </footer>
            <dialog
                ref={finish}
                className="lesson-dialog"
                aria-labelledby="end-heading"
                aria-describedby="end-description"
            >
                <div className="lesson-dialog-top">
                    <h2 id="end-heading">{t.endTitle}</h2>
                    <button
                        type="button"
                        className="station-icon"
                        aria-label={t.close}
                        onClick={() => finish.current?.close()}
                    >
                        <X size={20} />
                    </button>
                </div>
                <p id="end-description">{draft.trim() ? t.endDraft : t.endBody}</p>
                <div className="lesson-dialog-actions">
                    <button
                        type="button"
                        className="station-secondary"
                        onClick={() => finish.current?.close()}
                    >
                        {t.cancel}
                    </button>
                    <button
                        type="button"
                        className="station-primary"
                        disabled={locked}
                        onClick={() => {
                            finish.current?.close();
                            void send({ kind: "answer", text: "Finish." });
                        }}
                    >
                        {t.finish}
                    </button>
                </div>
            </dialog>
        </section>
    );
}
