// ARCHITECT: реальный чат: сессия и её репетитор читаются из GET /api/sessions (общий кэш со списком сессий),
// а сцена урока строится из серверного stage (useChat) и сообщений. Лента и старая шапка больше не рендерятся —
// вместо них LessonStage; их файлы сохранены и ждут отдельной уборки.
// ARCHITECT: меню сессии (переименование, сброс, удаление) переезжает в следующее ТЗ; здесь из действий
// сессии берётся только смена репетитора — она живёт в финале урока (TutorSwitchDialog).

import { Blobatar } from "@blobatar/react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import type { ChatLessonPlan } from "@/api/chat";
import { getBlobatarById, MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { fetchSessionSummaries } from "@/api/sessions";
import { ChatNotFound } from "@/components/chat/ChatNotFound";
import { LessonStage } from "@/components/lesson-stage/LessonStage";
import { StageComposer } from "@/components/lesson-stage/StageComposer";
import { StageHistoryDrawer } from "@/components/lesson-stage/StageHistoryDrawer";
import type { StageCardsModel } from "@/components/lesson-stage/StageCards";
import { TutorSwitchDialog } from "@/components/lesson-stage/TutorSwitchDialog";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useChat } from "@/hooks/useChat";
import type { ChatFeedMessage } from "@/hooks/useChat";
import { useProgress } from "@/hooks/useProgress";
import { useSessionActions } from "@/hooks/useSessionActions";
import { USE_MOCKS } from "@/lib/env";
import type { StageDto } from "@/lib/lesson-stage/contract";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import type { EnglishLevel } from "@/types/onboarding";

const CHAT_HEIGHT = "h-[calc(100dvh-3.5rem)] md:h-dvh";
// ARCHITECT: сетевые сбои и 5xx повторяем один раз; 4xx (включая 401 и 429) — нет, как у остальных чтений.
const MAX_RETRIES = 1;

function isClientError(error: unknown): boolean {
    return error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500;
}

// ARCHITECT: вход в чат показывает лоадер-сцену — персонажа в покое по центру. Здесь именно голый блобатар, а не
// TutorPresence: волна-эхо (data-testid=presence-wave) принадлежит сцене, и второй экземпляр в лоадере ловил бы
// визуальный гейт на гонке при подмене лоадер→сцена (§ ТЗ-21).
const LOADING_TUTOR = MOCK_BLOBATARS[0];

/**
 * View-model колонки карточек: собран из серверного message-payload — правки, викторина, слово и сводка урока
 * берутся у последнего ответа репетитора и его сцены, а обработчик ответа — у его же serverId. Логику не дублирует.
 */
function buildStageCards(
    messages: readonly ChatFeedMessage[],
    stage: StageDto | null,
    plan: ChatLessonPlan | null,
    level: EnglishLevel | null,
    terminal: boolean,
    pendingMessageId: string | null,
    answerQuiz: (serverId: string, answer: string) => void
): StageCardsModel {
    const pendingMessage =
        pendingMessageId === null
            ? undefined
            : messages.find(
                  (message) => message.serverId === pendingMessageId && message.cards !== null
              );
    const withCards =
        pendingMessage ??
        [...messages]
            .reverse()
            .find((message) => message.role === "assistant" && message.cards !== null);
    const serverId = withCards?.serverId ?? null;
    const at = withCards === undefined ? -1 : messages.indexOf(withCards);
    const source =
        at > 0
            ? ([...messages.slice(0, at)].reverse().find((message) => message.role === "user")
                  ?.content ?? null)
            : null;
    // ARCHITECT: сводку урока несёт итоговая карточка серверной сцены: клиент её не собирает сам (§16.8, § ТЗ-18).
    const wrapCard = stage?.cards.find((card) => card.kind === "wrap");
    const summary = wrapCard !== undefined && wrapCard.kind === "wrap" ? wrapCard.summary : null;

    return {
        corrections: withCards?.cards?.corrections ?? [],
        quiz: withCards?.cards?.quiz ?? null,
        quizState: withCards?.quizState ?? null,
        vocabWord: withCards?.cards?.vocabWord ?? null,
        summary,
        plan,
        source,
        level,
        terminal,
        // ARCHITECT: id источника очереди: по смене serverId карточки сбрасывают закрытые разборы (новый ход).
        sourceId: serverId,
        answer: serverId === null ? undefined : (value) => answerQuiz(serverId, value),
    };
}

export function RealChatView() {
    const { sessionId = "" } = useParams<{ sessionId: string }>();
    const { t: tChat } = useTranslation("chat");
    // ARCHITECT: ссылка на подписку берёт подпись из существующего ключа billing.page.title — новых строк для
    // ссылки задача не разрешает (§ ТЗ-15).
    const { t: tBilling } = useTranslation("billing");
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

    // ARCHITECT: смена репетитора — действие сессии (PATCH /api/sessions/:id, tutorId), живёт только в финале
    // урока. Drawer истории и picker смены — состояние страницы; refs возвращают фокус на свои кнопки.
    const actions = useSessionActions(sessionId, {});
    const [historyOpen, setHistoryOpen] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const historyButtonRef = useRef<HTMLButtonElement>(null);
    const switchButtonRef = useRef<HTMLButtonElement>(null);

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

    // ARCHITECT: гостя уводит с защищённого маршрута ProtectedRoute, а терминальный 401 — реакция
    // useAuthExpiry (выше): сама сцена лоадером на это не отвечает.
    if (userId === null) return null;

    // ARCHITECT: вход в чат показывает лоадер-сцену вместо скелетона: репетитор в покое по центру, без полосы
    // и карточек. Скелетон остаётся только у мок-ветки и fallback Suspense (§ ТЗ-21).
    if (isLoading)
        return (
            <div
                className={cn("relative flex min-h-0 flex-col overflow-clip bg-black", CHAT_HEIGHT)}
            >
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-3 py-4 md:px-6">
                    <div
                        aria-hidden="true"
                        className="flex h-[36dvh] justify-center lg:h-[56dvh] lg:max-h-[520px]"
                    >
                        <Blobatar
                            name={LOADING_TUTOR.name}
                            traits={LOADING_TUTOR.traits}
                            className="aspect-square h-full"
                        />
                    </div>
                    <p aria-live="polite" className="text-sm text-[#f0f0f5]/40">
                        {tChat("feed.loading")}
                    </p>
                </div>
            </div>
        );

    const summary = (data ?? []).find((item) => item.id === sessionId);

    if (summary === undefined) return <ChatNotFound />;

    const tutor = getBlobatarById(summary.tutorId);

    if (tutor === undefined) return <ChatNotFound />;

    // ARCHITECT: панель финала показывает серверные факты: закрытый урок или достигнутую цель. Клиент их не
    // выводит из ленты, поэтому финал у сцены ровно один.
    const lastStudent = [...chat.messages]
        .reverse()
        .find((message) => message.role === "user" || message.opening);
    const isTerminal = chat.isLessonClosed || chat.wrapOffer;
    const cards = buildStageCards(
        chat.messages,
        chat.stage,
        chat.plan,
        progress?.level ?? null,
        isTerminal,
        chat.pendingMessageId,
        chat.answerQuiz
    );

    const runLessonAction = (action: () => void): void => {
        setPendingPlan({ plan: lessonPlan });
        action();
    };

    // ARCHITECT: смена репетитора идёт только серверному контракту: PATCH меняет tutor_id и нового урока не
    // начинает, поэтому после смены достаточно перечитать историю. У мок-ветки контракта нет — смена NOOP.
    const switchTutor = async (tutorId: string): Promise<void> => {
        if (USE_MOCKS) return;

        await actions.changeTutor(tutorId);
        chat.reload();
    };

    return (
        <div className={cn("relative flex min-h-0 flex-col overflow-clip bg-black", CHAT_HEIGHT)}>
            <LessonStage
                stage={chat.stage}
                tutor={tutor}
                tutorLine={chat.tutorLine}
                task={chat.tutorTask}
                taskTranslation={chat.tutorTaskTranslation}
                theory={chat.tutorTheory}
                theoryRule={chat.plan?.rule}
                cards={cards}
                isAwaiting={chat.isStreaming}
                isLoading={chat.isLoading}
                reducedMotion={shouldReduceMotion}
                visible
                terminal={isTerminal}
                busy={busy}
                lessonQuota={chat.lessonQuota}
                studentText={lastStudent?.role === "user" ? lastStudent.content : undefined}
                onOpenHistory={() => setHistoryOpen(true)}
                onNewLesson={() => runLessonAction(chat.startLesson)}
                onSwitchTutor={() => setPickerOpen(true)}
                historyButtonRef={historyButtonRef}
                switchButtonRef={switchButtonRef}
            />
            {/* ARCHITECT: панель действий финала переехала в сцену урока (LessonStage): здесь только выбор
                между паузой и композером. Закрытый урок и достигнутая цель ходов не принимают — композер
                скрыт. */}
            {/* ARCHITECT: исчерпанная квота урока — тихая строка со ссылкой на подписку. Она стоит ВНЕ условия
                терминала: именно в финале видно, почему «Новый урок» может не сработать (§ ТЗ-15, ТЗ-23). */}
            {!isTerminal && chat.lessonQuota !== null && (
                <p
                    aria-live="polite"
                    className="shrink-0 px-3 pt-2 text-xs text-[#f0f0f5]/50 md:px-6"
                >
                    {tChat(
                        chat.lessonQuota === "monthly" ? "quota.monthlyLesson" : "quota.dailyLesson"
                    )}{" "}
                    <Link
                        to="/app/billing"
                        className="text-[#f0f0f5]/70 underline underline-offset-2 hover:text-[#f0f0f5]"
                    >
                        {tBilling("page.title")}
                    </Link>
                </p>
            )}
            {isTerminal ? null : isPaused ? (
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
                        <StageComposer disabled={chat.isStreaming} onSend={chat.send} />
                    </div>
                </>
            )}

            {/* ARCHITECT: история и смена репетитора — оверлеи сцены: их открывает полоса (кнопка истории) и
                действия финала; закрытие возвращает фокус на свою кнопку. */}
            <StageHistoryDrawer
                open={historyOpen}
                onOpenChange={setHistoryOpen}
                currentSessionId={sessionId}
                messages={chat.messages}
                triggerRef={historyButtonRef}
            />
            <TutorSwitchDialog
                open={pickerOpen}
                onOpenChange={setPickerOpen}
                currentTutorId={summary.tutorId}
                onConfirm={switchTutor}
                triggerRef={switchButtonRef}
            />
        </div>
    );
}
