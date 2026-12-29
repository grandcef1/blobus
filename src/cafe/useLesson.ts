import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Course, Locale, Tutor } from "../../server/learning/v2/public";
import type { Action, View } from "../../server/learning/v2/cafe-public";

import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { apiFetch, ApiError } from "@/api/client";
import { patchSessionSummary } from "@/api/sessions";

type ResponseView = View & {
    engine: "practice-v2";
    level?: string;
    id: string;
    revision: number;
    history?: { author: Tutor | "you"; text: string }[];
};
export function modeLabel(mode: Course["mode"]) {
    return mode[0].toUpperCase() + mode.slice(1);
}
export interface Speech {
    session: string;
    revision: number;
    text: string;
    language: Locale;
    author: Tutor;
}
export type Entry = Speech | { text: string; author: "you"; language: "en" };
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

function messageFor(error: unknown) {
    if (error instanceof ApiError) {
        if (error.code === "CHAT_COOLDOWN") return "Сделай паузу и попробуй чуть позже.";
        if (error.code === "LESSON_QUOTA_MONTHLY" || error.code === "LESSON_QUOTA")
            return "Лимит новых уроков исчерпан. История сохранена.";
        if (error.statusCode === 429) return "Достигнут лимит сообщений. Попробуй позже.";
        if (error.statusCode === 422) return "Переформулируй ответ. Задание осталось тем же.";
        if (error.statusCode === 409)
            return "Урок обновился в другой вкладке. Проверь последний вопрос.";
    }
    return "Не получилось получить ответ. Текст сохранён в поле ввода. Попробуй ещё раз.";
}

export function useLesson(sessionId: string) {
    const navigate = useNavigate();
    const cache = useQueryClient();
    const [notice, setNotice] = useState<string>();
    const [lesson, setLesson] = useState<Lesson>();
    const [missing, setMissing] = useState(false);
    const [pending, setPending] = useState<"start" | "act" | null>("start");
    const [draft, write] = useState("");
    const current = useRef<AbortController | null>(null);
    const refresh = () => {
        void cache.invalidateQueries({ queryKey: ["sessions"] });
        void cache.invalidateQueries({ queryKey: ["progress"] });
    };
    async function send(action?: Action, course?: Course) {
        if (current.current) return;
        const view = lesson?.view;
        if (!action && course && lesson && view?.practice && view.result.phase === "Setup") {
            if (course.mode === view.practice.course.mode)
                setLesson({ ...lesson, view: { ...view, practice: { ...view.practice, course } } });
            return;
        }
        const job = new AbortController();
        current.current = job;
        setPending(action ? "act" : "start");
        setNotice(undefined);
        const signal = AbortSignal.any([job.signal, AbortSignal.timeout(58000)]);
        const load = () =>
            apiFetch<ResponseView>("/chat/practice?sessionId=" + encodeURIComponent(sessionId), {
                signal,
            });
        try {
            if (action?.kind === "tutor" && lesson && view) {
                const session = await patchSessionSummary(sessionId, { tutorId: action.tutor });
                if (!session) throw new ApiError(404, "NOT_FOUND");
                if (!job.signal.aborted) {
                    setLesson({ ...lesson, view: { ...view, tutor: action.tutor } });
                    refresh();
                }
                return;
            }
            if (!action && view?.result.phase === "Closed") {
                await apiFetch("/chat/lesson", { method: "POST", body: { sessionId }, signal });
                refresh();
            }
            const next =
                action && view
                    ? await apiFetch<ResponseView>("/chat/practice", {
                          method: "POST",
                          body: {
                              sessionId,
                              id: view.id,
                              revision: view.revision,
                              course: view.practice?.course,
                              action,
                          },
                          signal,
                      })
                    : await load();
            if (job.signal.aborted) return;
            if (next.engine !== "practice-v2" || !next.practice) throw Error("INCOMPATIBLE_LESSON");
            if (next.practice.accepted === false) {
                setNotice(next.result.speech);
                if (lesson && view)
                    setLesson({
                        ...lesson,
                        view: { ...view, id: next.id, revision: next.revision },
                    });
                return;
            }
            setLesson(accept(lesson, next, action));
            write("");
            if (action) refresh();
        } catch (error) {
            if (job.signal.aborted) return;
            if (error instanceof ApiError) {
                if (error.statusCode === 404 || (error.statusCode === 400 && !action)) {
                    setMissing(true);
                    return;
                }
                if (error.statusCode === 401) {
                    navigate("/login", {
                        replace: true,
                        state: { from: "/app/chat/" + sessionId },
                    });
                    return;
                }
                if (error.statusCode === 403 && !action) {
                    navigate("/onboarding?step=assessment", { replace: true });
                    return;
                }
                if (error.statusCode === 409) {
                    const latest = await load().catch(() => null);
                    if (latest && !job.signal.aborted) setLesson(accept(undefined, latest));
                }
            }
            if (!job.signal.aborted)
                setNotice(
                    action?.kind === "tutor"
                        ? "Не удалось поменять репетитора. Попробуй ещё раз."
                        : messageFor(error)
                );
        } finally {
            if (current.current === job) {
                current.current = null;
                setPending(null);
            }
        }
    }
    const start = useEffectEvent(() => send());
    useEffect(() => {
        let active = true;
        queueMicrotask(() => {
            if (active) void start();
        });
        return () => {
            active = false;
            current.current?.abort();
            current.current = null;
        };
    }, []);
    return {
        notice,
        lesson,
        pending,
        draft,
        write,
        send,
        missing,
        newSession: () => navigate("/session/new"),
    };
}
