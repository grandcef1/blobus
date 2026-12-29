import { useEffect, useRef, useState } from "react";
import { ArrowUp, Languages, Lightbulb, MessageSquareText } from "lucide-react";
import type { Locale, Tutor } from "../../server/learning/v2/public";
import { Identity } from "../live/Identity";
import { copy } from "./copy";
import { Bar } from "./Bar";
import { Board } from "./Board";
import { PracticeSetup } from "./PracticeSetup";
import { modeLabel as courseName, useLesson, type Speak, type StartPractice } from "./useLesson";

interface CafeProps {
    speak?: Speak;
    preview?: StartPractice;
    initialTutor?: Tutor;
}

export function Cafe({ speak, preview, initialTutor }: CafeProps) {
    const [lang, change] = useState<Locale>("ru");
    const { notice, rephrase, lesson, pending, failed, retry, draft, write, send } = useLesson(
        speak,
        preview,
        initialTutor
    );
    const t = copy[lang];
    const city = document.documentElement.dataset.cafe === "city";
    const realPractice = document.documentElement.dataset.cafe === "practice-live";
    const free = realPractice || document.documentElement.dataset.cafe === "practice";
    const modeLabel = realPractice
        ? lesson?.view.practice?.model === "z-ai/glm-5.3"
            ? "OpenRouter · GLM-5.3 · A2"
            : "OpenRouter · GLM-4.7 · A2"
        : free
          ? "Имитация · Без сети"
          : city
            ? "Имитация · День в городе"
            : document.documentElement.dataset.cafe === "mock"
              ? "Тестовый поставщик"
              : document.documentElement.dataset.cafe === "live"
                ? "OpenRouter · GLM-4.7 · A2"
                : t.demo;
    const root = useRef<HTMLElement>(null);
    const floor = useRef<HTMLDivElement>(null);
    const view = lesson?.view;
    const speech = lesson?.speech;
    const course = view?.practice?.course;
    const simulation = course?.mode === "interview" && course.format === "simulation";
    const configuring = !!course && !realPractice && view?.result.phase === "Setup";
    const id = view?.tutor ?? initialTutor ?? "miya";
    const busy = pending !== null;
    const done = view?.result.stage.boards.some((b) => b.kind === "LessonSummary");
    const board = !!(view?.gap || view?.result.stage.boards.length);

    useEffect(() => {
        document.documentElement.lang = lang;
        if (free)
            document.title = "Blobus · " + (course ? courseName(course.mode) : "Практика") + " A2";
    }, [lang, free, course]);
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

    return (
        <main className="station" ref={root}>
            <Bar
                t={
                    free
                        ? {
                              ...t,
                              topic:
                                  view?.practice?.topic ||
                                  (course ? courseName(course.mode) : "Практика"),
                          }
                        : city
                          ? { ...t, topic: "День в городе" }
                          : t
                }
                lang={lang}
                change={change}
                id={id}
                history={lesson?.history ?? []}
                restart={() => {
                    if (!busy && !realPractice) send();
                }}
                starting={busy || realPractice}
                locked={(free && !preview) || city || failed || busy || !!done || !view}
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
                    {course && !configuring && (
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
                            course={course}
                            busy={busy || failed}
                            select={(choice) => send(undefined, choice)}
                            start={(text) => send({ kind: "answer", text })}
                        />
                    )}
                    {view &&
                        !simulation &&
                        (!free || view.practice?.topic) &&
                        !done &&
                        view.result.phase !== "Closing" && (
                            <div className="station-tools">
                                {(free
                                    ? (["scaffold"] as const)
                                    : (["translate", "explain", "scaffold"] as const)
                                ).map((request) => (
                                    <button
                                        key={request}
                                        id={request}
                                        disabled={busy || failed}
                                        onClick={(event) => {
                                            if (event.detail < 2) send({ kind: "help", request });
                                        }}
                                    >
                                        {request === "translate" ? (
                                            <Languages />
                                        ) : request === "explain" ? (
                                            <Lightbulb />
                                        ) : (
                                            <MessageSquareText />
                                        )}
                                        {free ? "Подсказка" : t[request]}
                                    </button>
                                ))}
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
                {rephrase && (
                    <p role="alert">
                        Ответ не принят. Напиши короткую фразу без кода и разметки. Задание осталось
                        тем же.
                    </p>
                )}
                {failed && (
                    <p role="alert">
                        {retry ? (
                            <>
                                {t.saved}{" "}
                                <button
                                    type="button"
                                    className="station-topic"
                                    id="retry"
                                    onClick={() => send({ kind: "answer", text: retry })}
                                >
                                    {t.resend}
                                </button>
                            </>
                        ) : view ? (
                            t.stopped
                        ) : (
                            t.failure
                        )}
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
                            {city || free ? (
                                <button
                                    type="button"
                                    id={free ? "finish-practice" : "finish-city"}
                                    disabled={busy || failed}
                                    onClick={() => send({ kind: "answer", text: "Finish." })}
                                >
                                    Завершить
                                </button>
                            ) : (
                                <label>
                                    {t.explanationLanguage}
                                    <select
                                        id="locale"
                                        value={lesson.locale}
                                        disabled={busy || failed}
                                        onChange={(e) =>
                                            send({
                                                kind: "locale",
                                                locale: e.target.value as Locale,
                                            })
                                        }
                                    >
                                        <option value="ru">RU</option>
                                        <option value="en">EN</option>
                                        <option value="es">ES</option>
                                    </select>
                                </label>
                            )}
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
                                maxLength={2000}
                                value={draft}
                                aria-label={t.answer}
                                placeholder={
                                    free && !view.practice?.topic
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
        </main>
    );
}
