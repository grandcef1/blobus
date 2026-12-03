// ARCHITECT: реальный чат: сессия и её репетитор читаются из GET /api/sessions (общий кэш со списком сессий),
// а лента строится из SSE-потока useChat. Истории с сервера нет — сообщения живут в состоянии страницы, как и
// в мок-режиме, где они лежат в памяти хранилища.
// ARCHITECT: в шапке есть меню сессии: переименование и смена репетитора идут в PATCH /api/sessions/:id, сброс —
// в POST /api/sessions/:id/reset, удаление — в DELETE. Прогресс не показывается: его нет в сводке сессии.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import type { ChatLessonPlan } from "@/api/chat";
import { getBlobatarById } from "@/api/mocks/blobatars";
import { fetchSessionSummaries } from "@/api/sessions";
import { fetchSettings } from "@/api/settings";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatNotFound } from "@/components/chat/ChatNotFound";
import { RealChatFeed } from "@/components/chat/RealChatFeed";
import { ChatSkeleton } from "@/components/dashboard/skeletons/ChatSkeleton";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useChat } from "@/hooks/useChat";
import { useProgress } from "@/hooks/useProgress";
import { useSessionActions } from "@/hooks/useSessionActions";
import { getModeLabelKey } from "@/lib/sessionTitle";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import type { EnhancedChatSession } from "@/types/session";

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

export function RealChatView() {
    const { sessionId = "" } = useParams<{ sessionId: string }>();
    const { t } = useTranslation("dashboard");
    const { t: tChat } = useTranslation("chat");
    const navigate = useNavigate();
    const userId = useAuthStore((state) => state.user?.id ?? null);
    // ARCHITECT: ключ ["sessions", userId] тот же, что у списка сессий: переход из списка в чат не делает
    // второй запрос, а созданная сессия появляется в кэше после инвалидации на шаге мастера.
    const { data, isLoading, error, isSuccess } = useQuery({
        queryKey: ["sessions", userId],
        queryFn: fetchSessionSummaries,
        enabled: userId !== null,
        retry: (failureCount, failure) => !isClientError(failure) && failureCount < MAX_RETRIES,
    });

    useAuthExpiry(error, isSuccess);

    // ARCHITECT: ключ ["settings"] тот же, что у страницы настроек: переход между экранами не делает второй
    // запрос, а переключатель озвучки в настройках виден чату без перезагрузки страницы.
    const { data: settings } = useQuery({
        queryKey: ["settings"],
        queryFn: fetchSettings,
        enabled: userId !== null,
    });

    const chat = useChat(sessionId);
    // ARCHITECT: уровень нужен карточке исправления: на A1-A2 под примерами показывается перевод. Он берётся из
    // той же сводки прогресса, что и на других экранах — отдельного запроса чат не делает.
    const { progress } = useProgress();
    // ARCHITECT: ответ на задание идёт отдельным вызовом, а вторая часть хода встаёт в ленту сама: странице
    // нечего хранить между репликами, поэтому выбранный ответ здесь не живёт (§спец. 3).
    // ARCHITECT: действия сессии — реальные: PATCH/DELETE/reset с оптимистичным кэшем и инвалидацией. Сброс
    // перечитывает историю (в ней уже новое приветствие), удаление уводит в список сессий.
    const actions = useSessionActions(sessionId, {
        onReset: chat.kind === "real" ? chat.reload : undefined,
        onRemoved: () => navigate("/app/sessions"),
    });

    // ARCHITECT: уроки живут внутри одного чата: «Закрепить» и «Новый урок» — действия хука, а не создание
    // сессии. Блокировка снимается сменой ссылки плана: ответ урока и перечитывание истории дают новый объект,
    // поэтому производного признака хватает без записи в эффекте, а серверный 409 остаётся второй защитой.
    const [pendingPlan, setPendingPlan] = useState<{
        readonly plan: ChatLessonPlan | null;
    } | null>(null);
    const lessonPlan = chat.kind === "real" ? chat.plan : null;
    const busy = pendingPlan !== null && pendingPlan.plan === lessonPlan;

    // ARCHITECT: пауза серверная: клиент только тикает обратный отсчёт и снимает блокировку по истечении — без
    // перезагрузки. Хуки стоят до ранних выходов: порядок вызовов одинаков в каждом рендере (§ ТЗ-8).
    const [now, setNow] = useState(() => Date.now());
    const cooldownUntil = chat.kind === "real" ? chat.cooldownUntil : null;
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

    // ARCHITECT: ветку выбирает страница по USE_MOCKS, поэтому сюда мок-состояние не попадает: скелетон —
    // защита от рассинхронизации флага и вида, а не ожидаемая ветка.
    if (chat.kind === "mock" || isLoading || userId === null) return <ChatSkeleton />;

    const summary = (data ?? []).find((item) => item.id === sessionId);

    if (summary === undefined) return <ChatNotFound />;

    const tutor = getBlobatarById(summary.tutorId);
    const modeKey = getModeLabelKey(summary.mode);
    const session: EnhancedChatSession = {
        id: summary.id,
        userId,
        // ARCHITECT: своё название пользователя, иначе имя репетитора: подпись под заголовком — режим.
        title: summary.title ?? tutor?.name ?? t("sessions.card.tutorFallback"),
        createdAt: Date.parse(summary.createdAt),
        repetitorId: summary.tutorId,
        learningMode: summary.mode,
        progress: { completedLessons: 0, totalLessons: 0, wordsLearned: 0, streakDays: 0 },
        lastActivityAt: Date.parse(summary.updatedAt),
        messages: [],
    };

    // ARCHITECT: панель финала показывает серверные факты: закрытый урок или офер закрепления. Клиент их не
    // выводит из ленты, поэтому у панели ровно две формы.
    const isTerminal = chat.isLessonClosed || chat.wrapOffer;

    const runLessonAction = (action: () => void): void => {
        setPendingPlan({ plan: lessonPlan });
        action();
    };

    return (
        <div className={cn("relative flex min-h-0 flex-col overflow-clip bg-black", CHAT_HEIGHT)}>
            <ChatHeader
                session={session}
                actions={actions}
                showProgress={false}
                subtitle={modeKey === null ? summary.mode : t(modeKey)}
                wordsIntroduced={chat.wordsIntroduced}
                wordsTotal={chat.wordsTotal}
                wordsProduced={chat.wordsProduced}
                turnsLeft={chat.turnsLeft}
                messagesLeft={chat.messagesLeft}
            />
            <RealChatFeed
                messages={chat.messages}
                session={session}
                plan={chat.plan}
                lessons={chat.lessons}
                isStreaming={chat.isStreaming}
                isAwaitingFollowUp={chat.isAwaitingFollowUp}
                terminal={isTerminal}
                error={chat.error}
                messagesRemaining={chat.messagesRemaining}
                isLoading={chat.isLoading}
                voiceEnabled={settings?.preferences.voiceEnabled ?? false}
                proPlan={settings?.plan === "pro"}
                level={progress?.level ?? null}
                onRetry={chat.retry}
                onStop={chat.stop}
                onQuizAnswered={chat.answerQuiz}
            />
            {/* ARCHITECT: урок не принимает ходов в финале: композер скрыт. При офере ученик выбирает закрепление
                или новый урок, при закрытом уроке — только новый; новой сессии при этом не создаётся. */}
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
                    <ChatInput disabled={chat.isStreaming} onSend={chat.send} />
                </>
            )}
        </div>
    );
}
