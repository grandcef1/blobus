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
    locale?: Locale;
    move?: "answer" | "setup" | "help" | "finish" | "exercise";
    completedAt?: string;
    acceptedAnswers?: number;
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
    const locale =
        action?.kind === "locale" ? action.locale : (view.locale ?? previous?.locale ?? "ru");
    const text = view.result.speech;
    const history: Entry[] = action && previous ? [...previous.history] : [];
    if (action?.kind === "answer" && action.text !== "Finish." && view.move !== "finish")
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
    } else if (!retain && action?.kind !== "exercise") history.push(speech);
    return { view, speech, locale, history };
}

const messages = {
    ru: {
        access: "Нет доступа к занятию. Проверь, в какой аккаунт ты вошёл.",
        pause: "Сделай паузу и попробуй чуть позже.",
        lessons: "Лимит новых занятий исчерпан. История сохранена.",
        limit: "Достигнут лимит сообщений. Попробуй позже.",
        invalid: "Переформулируй ответ. Задание осталось тем же.",
        topic: "Напиши тему или должность по-английски.",
        conflict: "Занятие обновилось. Проверь последний вопрос перед отправкой.",
        busy: "Репетитор временно занят. Попробуй ещё раз через минуту.",
        unknown: "Не удалось подтвердить отправку. Обнови занятие и проверь историю.",
        service: "Сервис занятий недоступен. Вернись чуть позже.",
        load: "Не удалось загрузить занятие. Проверь подключение.",
        tutor: "Не удалось поменять репетитора. Попробуй ещё раз.",
        exercise: "Не удалось выполнить упражнение. Можно повторить или продолжить разговор.",
    },
    en: {
        access: "You don’t have access to this lesson. Check which account you’re using.",
        pause: "Take a short break and try again later.",
        lessons: "You’ve reached the lesson limit. Your history is saved.",
        limit: "You’ve reached the message limit. Try again later.",
        invalid: "Rephrase your answer. The task is still the same.",
        topic: "Enter the topic or job title in English.",
        conflict: "The lesson changed. Check the latest question before sending.",
        busy: "Your tutor is temporarily busy. Try again in a minute.",
        unknown: "We couldn’t confirm delivery. Reload the lesson and check its history.",
        service: "The lesson service is unavailable. Please come back later.",
        load: "The lesson didn’t load. Check your connection.",
        tutor: "Couldn’t change your tutor. Please try again.",
        exercise: "The exercise could not be completed. Retry or continue the conversation.",
    },
    es: {
        access: "No tienes acceso a esta clase. Comprueba qué cuenta estás usando.",
        pause: "Haz una pausa y vuelve a intentarlo más tarde.",
        lessons: "Has alcanzado el límite de clases. Tu historial está guardado.",
        limit: "Has alcanzado el límite de mensajes. Inténtalo más tarde.",
        invalid: "Reformula tu respuesta. El ejercicio sigue siendo el mismo.",
        topic: "Escribe el tema o el puesto en inglés.",
        conflict: "La clase ha cambiado. Revisa la última pregunta antes de enviar.",
        busy: "Tu tutor está ocupado. Vuelve a intentarlo en un minuto.",
        unknown: "No se pudo confirmar el envío. Recarga la clase y revisa el historial.",
        service: "El servicio de clases no está disponible. Vuelve más tarde.",
        load: "No se pudo cargar la clase. Comprueba tu conexión.",
        tutor: "No se pudo cambiar de tutor. Inténtalo de nuevo.",
        exercise: "No se pudo completar el ejercicio. Reinténtalo o continúa la conversación.",
    },
};

function failure(error: unknown, mutation: boolean): keyof typeof messages.ru {
    if (error instanceof ApiError) {
        if (error.statusCode === 401 || error.statusCode === 403) return "access";
        if (error.code === "CHAT_COOLDOWN") return "pause";
        if (error.code === "LESSON_QUOTA_MONTHLY" || error.code === "LESSON_QUOTA")
            return "lessons";
        if (error.statusCode === 429) return "limit";
        if (error.statusCode === 422 || error.statusCode === 400) return "invalid";
        if (error.statusCode === 409) return "conflict";
        if (error.code === "PRACTICE_BUSY") return "busy";
        if (error.code === "PRACTICE_SERVICE") return "service";
    }
    return mutation ? "unknown" : "load";
}

export function useLesson(sessionId: string, lang: Locale = "ru") {
    const navigate = useNavigate();
    const cache = useQueryClient();
    const [notice, setNotice] = useState<string>();
    const [lesson, setLesson] = useState<Lesson>();
    const [missing, setMissing] = useState(false);
    const [pending, setPending] = useState<"start" | "act" | null>("start");
    const [draft, setDraft] = useState("");
    const [recovery, setRecovery] = useState<Action | "refresh">();
    const write = (value: string) => {
        setDraft(value);
        if (recovery !== "refresh") setRecovery(undefined);
    };
    const unconfirmed = useRef<string | undefined>(undefined);
    const current = useRef<AbortController | null>(null);
    const refresh = () => {
        void cache.invalidateQueries({ queryKey: ["sessions"] });
        void cache.invalidateQueries({ queryKey: ["progress"] });
    };
    async function send(action?: Action, course?: Course, reading = false) {
        if (current.current || (recovery === "refresh" && !reading)) return;
        const view = lesson?.view;
        const courseMode = view?.practice?.course;
        if (action?.kind === "answer" && view?.result.phase === "Closed") return;
        if (
            action?.kind === "answer" &&
            action.text === "Finish." &&
            view?.result.phase === "Setup" &&
            !view.practice?.topic
        )
            return;
        if (
            action?.kind === "help" &&
            (!view?.practice?.topic ||
                view.result.phase === "Closed" ||
                (courseMode?.mode === "interview" && courseMode.format === "simulation") ||
                (courseMode?.mode === "speaking" && action.request !== "scaffold") ||
                (action.request === "translate" && lesson?.locale === "en"))
        )
            return;
        setRecovery(undefined);
        const answer =
            action?.kind === "answer" && action.text !== "Finish." ? action.text : undefined;
        if (!reading) unconfirmed.current = undefined;
        if (answer && answer !== draft.trim()) setDraft(answer);
        if (!action && course && lesson && view?.practice && view.result.phase === "Setup") {
            if (course.mode === view.practice.course.mode)
                setLesson({ ...lesson, view: { ...view, practice: { ...view.practice, course } } });
            return;
        }
        const job = new AbortController();
        current.current = job;
        setPending(action ? "act" : "start");
        setNotice(undefined);
        const controller = new AbortController();
        const signal = controller.signal;
        job.signal.addEventListener("abort", () => controller.abort(), { once: true });
        const timer = setTimeout(() => controller.abort(), 58000);
        const load = () =>
            apiFetch<ResponseView>(
                "/chat/practice?sessionId=" + encodeURIComponent(sessionId) + "&ui=" + lang,
                {
                    signal,
                }
            );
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
            if (!reading && !action && view?.result.phase === "Closed") {
                await apiFetch("/chat/lesson", { method: "POST", body: { sessionId }, signal });
                refresh();
            }
            const next =
                action && view
                    ? await apiFetch<ResponseView>("/chat/practice", {
                          method: "POST",
                          body: {
                              sessionId,
                              ui: lang,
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
                setNotice(
                    lang !== "ru" && /[а-яё]/iu.test(next.result.speech)
                        ? messages[lang][view?.result.phase === "Setup" ? "topic" : "invalid"]
                        : next.result.speech
                );
                if (lesson && view)
                    setLesson({
                        ...lesson,
                        view: { ...view, id: next.id, revision: next.revision },
                    });
                return;
            }
            setLesson(accept(lesson, next, action));
            const lastInput = next.history?.[next.history.length - 2];
            const confirmed =
                reading &&
                view &&
                next.id === view.id &&
                next.revision === view.revision + 1 &&
                lastInput?.author === "you" &&
                lastInput.text === unconfirmed.current &&
                lastInput.text === draft.trim();
            unconfirmed.current = undefined;
            if (answer || confirmed || (!reading && !action))
                setDraft((value) => (value.trim() === (answer ?? draft.trim()) ? "" : value));
            if ((action && action.kind !== "exercise") || reading) refresh();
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
                if (error.code === "PRACTICE_PLACEMENT_REQUIRED" && !lesson && !action) {
                    navigate("/onboarding?step=assessment", { replace: true });
                    return;
                }
                if (error.statusCode === 409) {
                    const latest = await load().catch(() => null);
                    if (latest && !job.signal.aborted) {
                        setLesson(accept(undefined, latest));
                        refresh();
                        // A lost response can arrive as a conflict on retry.
                        // The reloaded board already owns the next valid actions.
                        if (
                            action?.kind === "exercise" &&
                            view &&
                            latest.id === view.id &&
                            latest.revision > view.revision
                        )
                            return;
                    } else if (!job.signal.aborted) {
                        setRecovery(action?.kind === "exercise" ? action : "refresh");
                    }
                }
            }
            if (job.signal.aborted) return;
            const reason = failure(
                error,
                !!action || (!reading && view?.result.phase === "Closed")
            );
            if (reason === "unknown") unconfirmed.current = answer;
            if (reason === "busy" && action) setRecovery(action);
            if (reason === "unknown" || reason === "load") setRecovery("refresh");
            if (action?.kind === "exercise" && reason === "unknown") setRecovery(action);
            setNotice(
                messages[lang][
                    reason === "unknown" && action?.kind === "exercise"
                        ? "exercise"
                        : action?.kind === "tutor" && reason === "unknown"
                          ? "tutor"
                          : reason
                ]
            );
        } finally {
            clearTimeout(timer);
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
        canRetry: !!recovery && !pending,
        retryMode: recovery === "refresh" ? "refresh" : recovery ? "send" : undefined,
        retry: () =>
            recovery === "refresh" ? send(undefined, undefined, true) : recovery && send(recovery),
        missing,
        newSession: () => navigate("/session/new"),
    };
}
