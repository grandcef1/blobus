// ARCHITECT: реальный чат: сессия и её репетитор читаются из GET /api/sessions (общий кэш со списком сессий),
// а сцена урока строится из серверного stage (useChat) и сообщений. Лента и старая шапка больше не рендерятся —
// вместо них LessonStage; их файлы сохранены и ждут отдельной уборки.
// ARCHITECT: меню сессии (переименование, смена репетитора, сброс, удаление) переезжает в следующее ТЗ вместе
// со своими функциями: сейчас оно не рендерится, поэтому и не импортируется.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import type { ChatLessonPlan } from "@/api/chat";
import { getBlobatarById } from "@/api/mocks/blobatars";
import { fetchSessionSummaries } from "@/api/sessions";
import { ChatNotFound } from "@/components/chat/ChatNotFound";
import { LessonStage } from "@/components/lesson-stage/LessonStage";
import { StageComposer } from "@/components/lesson-stage/StageComposer";
import type { StageCardsModel } from "@/components/lesson-stage/StageCards";
import { ChatSkeleton } from "@/components/dashboard/skeletons/ChatSkeleton";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useChat } from "@/hooks/useChat";
import type { ChatFeedMessage } from "@/hooks/useChat";
import { useProgress } from "@/hooks/useProgress";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import type { EnglishLevel } from "@/types/onboarding";

const CHAT_HEIGHT = "h-[calc(100dvh-3.5rem)] md:h-dvh";
// ARCHITECT: сетевые сбои и 5xx повторяем один раз; 4xx (включая 401 и 429) — нет, как у остальных чтений.
const MAX_RETRIES = 1;
/** Primary-кнопка терминальной панели: та же палитра, что у остальных действий приложения. */
const NEW_LESSON_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl bg-[#f0f0f5] px-5 text-sm font-medium text-black transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5] focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#f0f0f5]/30";
/** Второе действие панели финала: матовая кнопка рядом с primary — закрепить или начать урок. */
const SECONDARY_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-sm font-medium text-[#f0f0f5] transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5] focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:text-[#f0f0f5]/30";

function isClientError(error: unknown): boolean {
    return error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500;
}

/**
 * View-model колонки карточек: собран из серверного message-payload — правки, викторина, слово и блок слов
 * берутся у последнего ответа репетитора, а обработчик ответа — у его же serverId. Логику не дублирует.
 */
function buildStageCards(
    messages: readonly ChatFeedMessage[],
    plan: ChatLessonPlan | null,
    level: EnglishLevel | null,
    terminal: boolean,
    answerQuiz: (serverId: string, answer: string) => void
): StageCardsModel {
    const withCards = [...messages]
        .reverse()
        .find((message) => message.role === "assistant" && message.cards !== null);
    const withWords = [...messages]
        .reverse()
        .find((message) => message.role === "assistant" && message.words.length > 0);
    const serverId = withCards?.serverId ?? null;
    const at = withCards === undefined ? -1 : messages.indexOf(withCards);
    const source =
        at > 0
            ? ([...messages.slice(0, at)].reverse().find((message) => message.role === "user")
                  ?.content ?? null)
            : null;

    return {
        corrections: withCards?.cards?.corrections ?? [],
        quiz: withCards?.cards?.quiz ?? null,
        quizState: withCards?.quizState ?? null,
        vocabWord: withCards?.cards?.vocabWord ?? null,
        words: withWords?.words ?? [],
        plan,
        source,
        level,
        terminal,
        answer: serverId === null ? undefined : (value) => answerQuiz(serverId, value),
    };
}

export function RealChatView() {
    const { sessionId = "" } = useParams<{ sessionId: string }>();
    const { t: tChat } = useTranslation("chat");
    const shouldReduceMotion = useReducedMotion() ?? false;
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const { data, isLoading, error, isSuccess } = useQuery({
        queryKey: ["sessions", userId],
        queryFn: fetchSessionSummaries,
        enabled: userId !== null,
        retry: (failureCount, failure) => !isClientError(failure) && failureCount < MAX_RETRIES,
    });

    useAuthExpiry(error, isSuccess);

    const chat = useChat(sessionId);
    // ARCHITECT: уровень нужен карточке исправления: на A1-A2 под примерами показывается перевод. Он берётся из
    // той же сводки прогресса, что и на других экранах — отдельного запроса чат не делает.
    const { progress } = useProgress();

    // ARCHITECT: уроки живут внутри одного чата: «Закрепить» и «Новый урок» — действия хука, а не создание
    // сессии. Блокировка снимается сменой ссылки плана: ответ урока и перечитывание истории дают новый объект.
    const [pendingPlan, setPendingPlan] = useState<{
        readonly plan: ChatLessonPlan | null;
    } | null>(null);
    const lessonPlan = chat.plan;
    const busy = pendingPlan !== null && pendingPlan.plan === lessonPlan;

    // ARCHITECT: пауза серверная: клиент только тикает обратный отсчёт и снимает блокировку по истечении — без
    // перезагрузки. Хуки стоят до ранних выходов: порядок вызовов одинаков в каждом рендере (§ ТЗ-8).
    const [now, setNow] = useState(() => Date.now());
    const cooldownUntil = chat.cooldownUntil;
    const cooldownLeft =
        cooldownUntil === null
            ? 0
            : Math.max(0, Math.ceil((Date.parse(cooldownUntil) - now) / 1000));
    const isPaused = cooldownLeft > 0;

    useEffect(() => {
        if (!isPaused) return undefined;

        const timer = window.setInterval(() => setNow(Date.now()), 1000);

        return () => window.clearInterval(timer);
    }, [isPaused]);

    // ARCHITECT: мок- и real-ветка рисуют одну сцену: мок-ветка отдаёт свои фикстуры тем же полям, поэтому
    // развилки по виду здесь нет — скелетон остаётся только на загрузку и отсутствие пользователя.
    if (isLoading || userId === null) return <ChatSkeleton />;

    const summary = (data ?? []).find((item) => item.id === sessionId);

    if (summary === undefined) return <ChatNotFound />;

    const tutor = getBlobatarById(summary.tutorId);

    if (tutor === undefined) return <ChatNotFound />;

    // ARCHITECT: панель финала показывает серверные факты: закрытый урок или офер закрепления. Клиент их не
    // выводит из ленты, поэтому у панели ровно две формы.
    const isTerminal = chat.isLessonClosed || chat.wrapOffer;
    const cards = buildStageCards(
        chat.messages,
        chat.plan,
        progress?.level ?? null,
        isTerminal,
        chat.answerQuiz
    );

    const runLessonAction = (action: () => void): void => {
        setPendingPlan({ plan: lessonPlan });
        action();
    };

    return (
        <div className={cn("relative flex min-h-0 flex-col overflow-clip bg-black", CHAT_HEIGHT)}>
            <LessonStage
                stage={chat.stage}
                tutor={tutor}
                tutorLine={chat.tutorLine}
                cards={cards}
                isAwaiting={chat.isStreaming}
                isLoading={chat.isLoading}
                reducedMotion={shouldReduceMotion}
                visible
            />
            {/* ARCHITECT: урок не принимает ходов в финале: композер скрыт. При офере ученик выбирает
                закрепление или новый урок, при закрытом уроке — только новый; новой сессии не создаётся. */}
            {isTerminal ? (
                <div className="shrink-0 border-t border-white/5 px-3 py-4 md:px-6">
                    <div className="mx-auto flex max-w-3xl flex-col items-center gap-3">
                        <p className="text-center text-xs text-[#f0f0f5]/40">
                            {tChat(chat.wrapOffer ? "wrap.offerHint" : "wrap.terminal")}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-3">
                            {chat.wrapOffer && (
                                <button
                                    type="button"
                                    aria-label={tChat("wrap.consolidate")}
                                    disabled={busy}
                                    onClick={() => runLessonAction(chat.extendLesson)}
                                    className={NEW_LESSON_BUTTON}
                                >
                                    {tChat("wrap.consolidate")}
                                </button>
                            )}
                            <button
                                type="button"
                                aria-label={tChat("wrap.newLesson")}
                                disabled={busy}
                                onClick={() => runLessonAction(chat.startLesson)}
                                className={chat.wrapOffer ? SECONDARY_BUTTON : NEW_LESSON_BUTTON}
                            >
                                {tChat("wrap.newLesson")}
                            </button>
                        </div>
                    </div>
                </div>
            ) : isPaused ? (
                // ARCHITECT: пауза важнее композера, но слабее закрытого урока: ввод заблокирован, вместо него
                // тихая строка с обратным отсчётом. Объявление о паузе — одно (aria-live polite), а тикающие
                // цифры объявляются выключенными: скринридер не читает каждую секунду (§ ТЗ-8).
                <div className="shrink-0 border-t border-white/5 px-3 py-4 md:px-6">
                    <p className="mx-auto flex max-w-3xl items-center justify-center gap-2 text-xs text-[#f0f0f5]/50">
                        <span aria-live="polite">{tChat("wrap.paused")}</span>
                        <span
                            role="timer"
                            aria-live="off"
                            className="tabular-nums text-[#f0f0f5]/70"
                        >
                            {cooldownLeft}
                        </span>
                    </p>
                </div>
            ) : (
                <>
                    {chat.quotaResetNotice && (
                        <p
                            aria-live="polite"
                            className="shrink-0 px-3 pt-2 text-xs text-[#f0f0f5]/50 md:px-6"
                        >
                            {tChat("notice.quotaReset")}
                        </p>
                    )}
                    {/* ARCHITECT: строка ввода прижата к низу; нижний отступ safe-area уже даёт сам композер
                        (pb-[env(safe-area-inset-bottom)]) — это произвольное значение, в шкале Tailwind его нет. */}
                    <div className="sticky bottom-0 z-10">
                        <StageComposer
                            expects={chat.stage?.expects ?? null}
                            disabled={chat.isStreaming}
                            onSend={chat.send}
                        />
                    </div>
                </>
            )}
        </div>
    );
}
