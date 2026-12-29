import { useEffect, useRef, useState } from "react";
import { ArrowUp, Lightbulb } from "lucide-react";
import type { Locale } from "../../server/learning/v2/public";
import { Identity } from "../live/Identity";
import { copy } from "./copy";
import { Bar } from "./Bar";
import { Board } from "./Board";
import { PracticeSetup } from "./PracticeSetup";
import { ChatNotFound } from "@/components/chat/ChatNotFound";
import { modeLabel as courseName, useLesson } from "./useLesson";
import "./station.css";

export function Cafe({ sessionId }: { sessionId: string }) {
    const [lang, change] = useState<Locale>("ru");
    const { notice, lesson, pending, draft, write, send, missing, newSession } =
        useLesson(sessionId);
    const t = copy[lang];
    const level = lesson?.view.level;
    const modeLabel = level ? "GLM-4.7 · " + level : "Blobus";
    const failed = !lesson && pending === null;
    const root = useRef<HTMLElement>(null);
    const floor = useRef<HTMLDivElement>(null);
    const view = lesson?.view;
    const speech = lesson?.speech;
    const course = view?.practice?.course;
    const simulation = course?.mode === "interview" && course.format === "simulation";
    const configuring = !!course && view?.result.phase === "Setup";
    const id = view?.tutor ?? "miya";
    const busy = pending !== null;
    const done = view?.result.stage.boards.some((b) => b.kind === "LessonSummary");
    const board = !!(view?.gap || view?.result.stage.boards.length);
    useEffect(() => {
        const viewport = window.visualViewport;
        function resize() {
            const height = viewport?.height ?? window.innerHeight;
            root.current?.style.setProperty("--screen", height + "px");
            const area = floor.current;
            const heading = area?.querySelector("h1");
            if (area && heading) {
                area.scrollTop = Math.max(
                    0,
                    area.scrollTop +
                        heading.getBoundingClientRect().top -
                        area.getBoundingClientRect().top -
                        area.clientHeight / 10
                );
            }
        }
        resize();
        viewport?.addEventListener("resize", resize);
        return () => viewport?.removeEventListener("resize", resize);
    }, [view]);

    // Return keyboard focus when a choice or the input has been replaced.
    useEffect(() => {
        if (!view || busy || document.activeElement !== document.body) return;
        const target = done
            ? ".station-topic"
            : view.gap?.options
              ? ".gap-options button"
              : "textarea";
        root.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
    }, [view, busy, done]);
    if (missing) return <ChatNotFound />;
    return (
        <section
            className="station classroom"
            aria-label="Урок"
            data-engine="practice-v2"
            ref={root}
            lang={lang}
        >
            <Bar
                t={{
                    ...t,
                    topic: view?.practice?.topic || (course ? courseName(course.mode) : "Практика"),
                }}
                lang={lang}
                change={change}
                id={id}
                level={level ?? "…"}
                history={lesson?.history ?? []}
                newSession={newSession}
                starting={busy}
                locked={failed || busy || !view}
                pick={(tutor) => send({ kind: "tutor", tutor })}
            />
            <div className="station-floor" ref={floor}>
                <div className="station-center">
                    <Identity
                        scripted
                        id={id}
                        name={t[id]}
                        state={
                            busy ? "thinking" : done ? "finished" : board ? "explaining" : "waiting"
                        }
                    />
                    {course && (
                        <p className="practice-mode">
                            {courseName(course.mode)}
                            {course.mode === "interview"
                                ? simulation
                                    ? " · Симуляция"
                                    : " · Тренировка"
                                : ""}
                            {view?.practice?.task && " · " + view.practice.task}
                        </p>
                    )}
                    {speech && speech.author !== id && <p>{t[speech.author]}</p>}
                    <h1
                        hidden={!!view?.localGap}
                        aria-live="polite"
                        lang={speech?.language ?? lang}
                    >
                        {speech?.text ?? (failed ? t.Error : t.loading)}
                    </h1>
                    {view?.practice?.resume && <p lang="en">{view.practice.resume}</p>}
                    {configuring && (
                        <PracticeSetup
                            fixedMode
                            course={course}
                            busy={busy || failed}
                            select={(choice) => send(undefined, choice)}
                            start={(text) => send({ kind: "answer", text })}
                        />
                    )}
                    {view &&
                        !simulation &&
                        view.practice?.topic &&
                        !done &&
                        view.result.phase !== "Closing" && (
                            <div className="station-tools">
                                <button
                                    id="scaffold"
                                    disabled={busy}
                                    onClick={(event) => {
                                        if (event.detail < 2)
                                            send({ kind: "help", request: "scaffold" });
                                    }}
                                >
                                    <Lightbulb />
                                    {{ ru: "Подсказка", en: "Hint", es: "Pista" }[lang]}
                                </button>
                            </div>
                        )}
                    {view && (
                        <Board
                            view={view}
                            lang={lang}
                            locale={lesson.locale}
                            t={t}
                            busy={busy || failed}
                            send={send}
                        />
                    )}
                </div>
            </div>
            <footer className="station-bottom">
                {notice && (
                    <p role="alert" lang="ru">
                        {notice}
                    </p>
                )}
                {done || !view ? (
                    <>
                        {(done || failed) && (
                            <button
                                className="station-topic"
                                disabled={busy}
                                onClick={() => send()}
                            >
                                {done ? t.new : t.retry}
                            </button>
                        )}
                        <p>{modeLabel}</p>
                    </>
                ) : (
                    <>
                        <div className="station-info">
                            <span className="demo" role="status">
                                {busy ? t.Thinking : modeLabel}
                            </span>
                            <button
                                type="button"
                                id="finish-practice"
                                disabled={busy}
                                onClick={() => send({ kind: "answer", text: "Finish." })}
                            >
                                {{ ru: "Завершить", en: "Finish", es: "Terminar" }[lang]}
                            </button>
                        </div>
                        <form
                            aria-busy={busy || failed}
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (!failed && !busy && draft.trim())
                                    send({ kind: "answer", text: draft.trim() });
                            }}
                        >
                            <textarea
                                rows={1}
                                maxLength={600}
                                value={draft}
                                aria-label={t.answer}
                                placeholder={
                                    !view.practice?.topic
                                        ? course?.mode === "interview"
                                            ? "Должность на английском"
                                            : course?.mode === "grammar"
                                              ? "Правило на английском"
                                              : course?.mode === "general"
                                                ? "Ситуация на английском"
                                                : "Тема на английском"
                                        : t.answer
                                }
                                readOnly={busy || failed}
                                onChange={(e) => write(e.target.value)}
                                onKeyDown={(e) => {
                                    if (
                                        e.key === "Enter" &&
                                        !e.shiftKey &&
                                        !e.nativeEvent.isComposing
                                    ) {
                                        e.preventDefault();
                                        if (!e.repeat) e.currentTarget.form?.requestSubmit();
                                    }
                                }}
                            />
                            <button
                                id="send"
                                type="submit"
                                disabled={failed || busy || !draft.trim()}
                                aria-label={t.send}
                            >
                                <ArrowUp size={21} />
                            </button>
                        </form>
                    </>
                )}
            </footer>
        </section>
    );
}
