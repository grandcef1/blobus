import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Course, Locale, Tutor } from "../../server/learning/v2/public";
import type { Action, View } from "../../server/learning/v2/cafe-public";

type ResponseView = View & {
    id: string;
    revision: number;
    history?: { author: Tutor | "you"; text: string }[];
};
export function modeLabel(mode: Course["mode"]) {
    return mode[0].toUpperCase() + mode.slice(1);
}
const storageKey = "blobus.offline.practice.v2";
function tabSession(value?: string) {
    if (document.documentElement.dataset.cafe !== "practice") return;
    try {
        if (value) sessionStorage.setItem(storageKey, value);
        else return sessionStorage.getItem(storageKey);
    } catch {
        // Storage is optional. A privacy setting must not prevent a new lesson.
    }
}
export interface Speech {
    session: string;
    revision: number;
    text: string;
    language: Locale;
    author: Tutor;
}
export type Entry = Speech | { text: string; author: "you"; language: "en" };
export type Speak = (line: Speech) => () => void;
export type StartPractice = (course?: Course) => Promise<{
    initial: View;
    act: (action: Action) => Promise<View>;
}>;

interface Lesson {
    view: ResponseView;
    speech: Speech;
    locale: Locale;
    history: Entry[];
}

function accept(previous: Lesson | undefined, view: ResponseView, action?: Action): Lesson {
    const locale = action?.kind === "locale" ? action.locale : (previous?.locale ?? "ru");
    const text = view.result.speech;
    const history: Entry[] = action && previous ? [...previous.history] : [];
    if (action?.kind === "answer")
        history.push({ author: "you", text: action.text, language: "en" });
    // ARCHITECT: смена профиля и раскрытие доски могут вернуть прежнюю реплику.
    // Сохраняем её автора и идентичность для истории и воспроизведения.
    const retain =
        action &&
        (view.localGap || (action.kind !== "answer" && action.kind !== "help")) &&
        previous?.speech.text === text;
    const speech: Speech = retain
        ? previous.speech
        : {
              session: view.id,
              revision: view.revision,
              text,
              author: view.tutor,
              language:
                  action?.kind === "help" || (view.practice && /[а-яё]/iu.test(text))
                      ? locale
                      : "en",
          };
    if (!action && view.history?.length) {
        for (const [index, line] of view.history.entries()) {
            history.push(
                line.author === "you"
                    ? { ...line, author: "you", language: "en" }
                    : {
                          ...speech,
                          ...line,
                          author: line.author,
                          language: /[а-яё]/iu.test(line.text) ? "ru" : "en",
                          revision: index,
                      }
            );
        }
    } else if (!retain) history.push(speech);
    return { view, speech, locale, history };
}

export function useLesson(speak?: Speak, preview?: StartPractice, initialTutor?: Tutor) {
    const [notice, setNotice] = useState<string>();
    const [rephrase, setRephrase] = useState(false);
    const [lesson, setLesson] = useState<Lesson>();
    const [pending, setPending] = useState<"start" | "act" | null>("start");
    const [retry, setRetry] = useState<string>();
    const [failed, setFailed] = useState(false);
    const [draft, write] = useState("");
    const current = useRef<AbortController | null>(null);
    const local = useRef<Awaited<ReturnType<StartPractice>> | null>(null);
    const speech = pending === "start" ? undefined : lesson?.speech;

    useEffect(() => {
        if (!speech || !speak) return;
        try {
            return speak(speech);
        } catch {
            return;
        }
    }, [speech, speak]);

    async function send(action?: Action, course?: Course, restore?: string | null) {
        if (
            action &&
            (current.current ||
                !lesson ||
                (failed && (!retry || action.kind !== "answer" || action.text !== retry)))
        )
            return;
        current.current?.abort();
        const job = new AbortController();
        current.current = job;
        const path = action ? "act" : "start";
        setPending(path);
        setRetry(undefined);
        setFailed(false);
        setRephrase(false);
        setNotice(undefined);
        const view = lesson?.view;
        const body =
            action && view
                ? { id: view.id, revision: view.revision, action }
                : {
                      locale: lesson?.locale ?? "ru",
                      tutor: view?.tutor ?? "miya",
                      ...(document.documentElement.dataset.cafe === "practice"
                          ? { course: course ?? view?.practice?.course }
                          : {}),
                  };
        try {
            async function remoteView(): Promise<ResponseView | undefined> {
                const post = (endpoint: string, payload: unknown) =>
                    fetch("/api/" + endpoint, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                        signal: job.signal,
                    });
                let response = restore
                    ? await post("restore", { id: restore })
                    : await post(path, body);
                if (restore && response.status === 404 && !job.signal.aborted) {
                    response = await post("start", body);
                    if (!job.signal.aborted)
                        setNotice("Предыдущее занятие уже недоступно. Можно начать новое.");
                }
                if (response.status === 406 && !job.signal.aborted && action?.kind === "answer") {
                    setRephrase(true);
                    return;
                }
                if (response.status === 422 && lesson && view && action?.kind === "answer") {
                    const { revision } = await response.json();
                    if (!job.signal.aborted && revision === view.revision + 1 && !retry) {
                        setRetry(action.text);
                        write(action.text);
                        setLesson({ ...lesson, view: { ...view, revision } });
                    }
                }
                if (!response.ok) throw new Error();
                return response.json();
            }
            async function previewView(start: StartPractice): Promise<ResponseView> {
                if (action) {
                    if (!view || !local.current) throw new Error("NO_LESSON");
                    if (action.kind === "tutor")
                        return { ...view, tutor: action.tutor, revision: view.revision + 1 };
                    const result = await local.current.act(action);
                    return {
                        ...result,
                        tutor: view.tutor,
                        id: view.id,
                        revision: view.revision + 1,
                    };
                }
                const session = await start(course ?? view?.practice?.course);
                if (!job.signal.aborted) local.current = session;
                return {
                    ...session.initial,
                    tutor: view?.tutor ?? initialTutor ?? session.initial.tutor,
                    id: crypto.randomUUID(),
                    revision: 0,
                };
            }
            const next = await (preview ? previewView(preview) : remoteView());
            if (!next || job.signal.aborted) return;
            if (action && view && (next.id !== view.id || next.revision <= view.revision))
                throw new Error();
            if (lesson && view && action && next.practice?.accepted === false) {
                // ARCHITECT: The server consumed a revision, not a lesson turn.
                setLesson({ ...lesson, view: { ...view, revision: next.revision } });
                setNotice(next.result.speech);
                return;
            }
            if (!preview && !action) tabSession(next.id);
            setLesson(accept(lesson, next, action));
            if (
                (!action && (!course || course.mode !== view?.result.mode)) ||
                action?.kind === "answer"
            )
                write("");
        } catch {
            if (!job.signal.aborted) setFailed(true);
        } finally {
            if (current.current === job) {
                current.current = null;
                setPending(null);
            }
        }
    }

    const start = useEffectEvent(() =>
        send(undefined, undefined, preview ? undefined : tabSession())
    );
    useEffect(() => {
        let active = true;
        queueMicrotask(() => {
            if (active) void start();
        });
        return () => {
            active = false;
            current.current?.abort();
        };
    }, []);
    return { notice, rephrase, lesson, pending, failed, retry, draft, write, send };
}
