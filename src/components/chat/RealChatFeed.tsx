// ARCHITECT: лента реального чата собирает реплики в группы (MessageGroup): карточки ответа идут под репликой
// репетитора, отступ pl-11 выравнивает их по тексту (аватар size-8 плюс gap-3).
// ARCHITECT: aria-live="polite" на постоянном контейнере объявляет растущий ответ: текст приходит дельтами,
// и без live-региона скринридер прочитал бы только кадр по уходу фокуса.
// ARCHITECT: пока ответ печатается, рядом с подписью встаёт кнопка остановки: прерванная генерация не
// сохраняется, а повтор доступен из той же ленты (server/routes/chat.ts возвращает резерв квоты, §16.7).

import { Fragment, useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChatErrorKind, ChatFeedMessage } from "@/hooks/useChat";
import type { ChatLessonBoundary, ChatLessonPlan } from "@/api/chat";
import { stopPlayback } from "@/lib/speechPlayback";
import type { EnhancedChatSession } from "@/types/session";
import type { EnglishLevel } from "@/types/onboarding";
import { LessonGoalCard } from "./LessonGoalCard";
import type { DatedGroup } from "./messages/grouping";
import { formatFeedTime, groupMessages, withDateDividers } from "./messages/grouping";
import { ChatDateDivider, MessageGroup } from "./messages/MessageGroup";
import { TypingIndicator } from "./TypingIndicator";

interface RealChatFeedProps {
    readonly messages: readonly ChatFeedMessage[];
    readonly session: EnhancedChatSession;
    /** План урока: карточка цели над лентой; null — плана нет (старая сессия или сервер без него). */
    readonly plan: ChatLessonPlan | null;
    /** Границы уроков по возрастанию времени: разделители старта и финала в одной ленте. */
    readonly lessons: readonly ChatLessonBoundary[];
    /** История сессии в пути: лента показывает скелетон, а не пустой экран. */
    readonly isLoading: boolean;
    readonly isStreaming: boolean;
    /** Вторая часть хода в пути: индикатор набора встаёт в группу репетитора без аватара. */
    readonly isAwaitingFollowUp: boolean;
    /**
     * Терминальное состояние урока (закрыт или офер закрепления): только тогда в ленте рисуется блок слов
     * финала. Пока урок открыт, список слов уроку не подсказка, а спойлер (§16.6).
     */
    readonly terminal: boolean;
    readonly error: ChatErrorKind | null;
    readonly messagesRemaining: number | null;
    /** Настройка voiceEnabled: выключена — кнопки озвучки в ленте нет. */
    readonly voiceEnabled: boolean;
    /** Тариф из entitlements: pro озвучивает провайдер, остальные читают браузерным синтезом. */
    readonly proPlan: boolean;
    /** Уровень ученика: на A1-A2 под примерами правок показывается перевод. */
    readonly level: EnglishLevel | null;
    readonly onRetry: () => void;
    readonly onStop: () => void;
    /** Ответ на задание: id сообщения с карточкой и выбор ученика — их сверяет сервер. */
    readonly onQuizAnswered: (serverId: string, answer: string) => void;
}

const RETRY_BUTTON =
    "flex min-h-11 items-center rounded-full border border-white/10 bg-white/[0.04] px-3 text-xs text-[#f0f0f5]/70 transition-colors hover:border-white/25 hover:text-[#f0f0f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";

// ARCHITECT: карточки рисуются отдельными блоками, поэтому у сообщения всегда тип "text": legacy-ветки
// MessageRenderer сработали бы на неполных метаданных.
// ARCHITECT: скелетон повторяет раскладку ленты: слева и справа, разной ширины, поэтому после загрузки
// сообщения не переставляются.
const SKELETON_ROWS = [
    { id: 0, side: "left", width: "w-64" },
    { id: 1, side: "right", width: "w-44" },
    { id: 2, side: "left", width: "w-72" },
] as const;

/** Ожидание истории: полосы ленты вместо пустого чёрного экрана. */
function FeedSkeleton() {
    return (
        <div className="flex flex-col gap-5" aria-busy="true">
            {SKELETON_ROWS.map((row) => (
                <div
                    key={row.id}
                    className={row.side === "right" ? "flex justify-end" : "flex items-start gap-3"}
                >
                    {row.side === "left" && <Skeleton className="size-8 shrink-0 rounded-2xl" />}
                    <Skeleton className={`h-16 ${row.width} rounded-2xl`} />
                </div>
            ))}
        </div>
    );
}

/** Элемент таймлайна: группа ленты или граница урока — разделитель старта или финала. */
type FeedTimelineItem =
    | {
          readonly kind: "divider";
          readonly key: string;
          readonly edge: "start" | "end";
          readonly lesson: ChatLessonBoundary;
          /** Время разделителя: начало урока или последняя реплика закрытого урока. */
          readonly at: number;
      }
    | { readonly kind: "group"; readonly key: string; readonly dated: DatedGroup };

/** Урок сообщения: последняя граница не позже времени; сообщения вне интервалов — последний урок. */
function lessonIndexOf(at: number, starts: readonly number[]): number {
    let found = starts.length - 1;

    for (let index = 0; index < starts.length; index += 1) {
        if (at < (starts[index] ?? 0)) break;

        found = index;
    }

    return found;
}

/** Ключ последней группы таймлайна: по нему решаются анимация и индикатор набора. */
function lastGroupKeyOf(items: readonly FeedTimelineItem[]): string | null {
    for (let index = items.length - 1; index >= 0; index -= 1) {
        const item = items[index];

        if (item !== undefined && item.kind === "group") return item.key;
    }

    return null;
}

/**
 * Таймлайн ленты: сообщения одного урока группируются отдельно, поэтому граница урока не попадает внутрь
 * группы. Разделители даты считаются по всей ленте — как и раньше, без дублей на стыке уроков.
 */
function buildTimeline(
    messages: readonly ChatFeedMessage[],
    lessons: readonly ChatLessonBoundary[]
): readonly FeedTimelineItem[] {
    if (lessons.length === 0)
        return withDateDividers(groupMessages(messages)).map((dated) => ({
            kind: "group",
            key: dated.group.key,
            dated,
        }));

    const starts = lessons.map((lesson) => Date.parse(lesson.startedAt));
    // Сегмент — подряд идущие сообщения одного урока: его группы собираются отдельно от соседнего урока.
    const segments: { readonly lesson: number; readonly messages: ChatFeedMessage[] }[] = [];

    for (const message of messages) {
        const lesson = lessonIndexOf(message.createdAt, starts);
        const open = segments[segments.length - 1];

        if (open !== undefined && open.lesson === lesson) open.messages.push(message);
        else segments.push({ lesson, messages: [message] });
    }

    const grouped = segments.map((segment) => groupMessages(segment.messages));
    const dated = withDateDividers(grouped.flat());
    const items: FeedTimelineItem[] = [];
    let cursor = 0;

    segments.forEach((segment, index) => {
        const lesson = lessons[segment.lesson];
        const previous = segments[index - 1];
        const next = segments[index + 1];
        const first = segment.messages[0];
        const last = segment.messages[segment.messages.length - 1];
        const start = starts[segment.lesson] ?? 0;

        if (lesson !== undefined && (previous === undefined || previous.lesson !== segment.lesson))
            items.push({
                kind: "divider",
                key: `lesson-start-${lesson.id}`,
                edge: "start",
                lesson,
                at: Number.isNaN(start) ? (first?.createdAt ?? 0) : start,
            });

        for (const group of grouped[index] ?? []) {
            const entry = dated[cursor];
            cursor += 1;

            if (entry !== undefined) items.push({ kind: "group", key: group.key, dated: entry });
        }

        // ARCHITECT: финал стоит после последней реплики урока: перед следующей границей или в конце ленты.
        // Разделитель конца — только у закрытой границы: офер закрепления ещё не финал, блока слов он не
        // отменяет, но разделителя «Урок завершён» у него нет.
        if (
            lesson !== undefined &&
            lesson.closed === true &&
            (next === undefined || next.lesson !== segment.lesson)
        )
            items.push({
                kind: "divider",
                key: `lesson-end-${lesson.id}`,
                edge: "end",
                lesson,
                at: last?.createdAt ?? start,
            });
    });

    return items;
}

/** Разделитель границы урока: время, метка и цель с правилом одной строкой — без карточки и заливки. */
function LessonDivider({
    edge,
    lesson,
    at,
}: {
    readonly edge: "start" | "end";
    readonly lesson: ChatLessonBoundary;
    readonly at: number;
}) {
    const { t, i18n } = useTranslation("chat");
    const label = t(edge === "start" ? "lesson.start" : "lesson.end");
    const detail = [lesson.goal, lesson.rule].filter((part) => part !== "").join(" · ");
    const time = at > 0 ? formatFeedTime(at, i18n.language) : null;

    return (
        <section
            aria-label={edge === "start" && detail !== "" ? `${label}: ${detail}` : label}
            className="flex items-center gap-3 border-t border-white/5 pt-3 text-xs text-[#f0f0f5]/40"
        >
            <span className="shrink-0">{label}</span>
            {edge === "start" && detail !== "" && (
                <span className="min-w-0 truncate">{detail}</span>
            )}
            {time !== null && (
                <time
                    dateTime={new Date(at).toISOString()}
                    className="ml-auto shrink-0 tabular-nums"
                >
                    {time}
                </time>
            )}
        </section>
    );
}

export function RealChatFeed({
    messages,
    session,
    plan,
    lessons,
    isLoading,
    isStreaming,
    isAwaitingFollowUp,
    terminal,
    error,
    messagesRemaining,
    voiceEnabled,
    proPlan,
    level,
    onRetry,
    onStop,
    onQuizAnswered,
}: RealChatFeedProps) {
    const { t } = useTranslation("chat");
    const shouldReduceMotion = useReducedMotion();
    // ARCHITECT: автоскролл ставится самому контейнеру ленты: scrollIntoView тянет за собой и внешние блоки
    // (шапку и поле ввода уводило за край окна), а прокручивать страницу чат не должен (§спец. 1).
    const scrollRef = useRef<HTMLDivElement>(null);
    // ARCHITECT: три точки показываются только до первого текста: с первым символом встаёт пузырь, и ожидание
    // заменяется печатью ответа (§3.8). Второй случай — пауза перед второй частью хода.
    const lastMessage = messages[messages.length - 1];
    const isAwaitingFirstText =
        lastMessage === undefined ||
        (lastMessage.role === "assistant" && lastMessage.content === "");
    // ARCHITECT: таймлайн считается по сообщениям и границам уроков: чистые функции, поэтому useMemo хватает.
    const timeline = useMemo(() => buildTimeline(messages, lessons), [messages, lessons]);
    const lastGroupKey = lastGroupKeyOf(timeline);
    // ARCHITECT: «возвращение» видно только у незавершённого урока из истории: как только ученик написал сам
    // (в ленте появилась живая реплика), подсказка уходит — урок уже идёт (§спец. 7).
    const isResuming =
        plan !== null &&
        !plan.completed &&
        messages.length > 0 &&
        messages.every((message) => !message.live);

    // ARCHITECT: автоскролл ленты — это движение; при reduced motion прокрутка мгновенная (как в мок-ленте).
    useEffect(() => {
        const container = scrollRef.current;

        if (container === null) return;

        // ARCHITECT: feature-detect: в браузере прокрутка плавная как раньше, а jsdom и среды без Element.scrollTo
        // не роняют ленту — фоллбэк ставит позицию напрямую (та же точка прокрутки).
        if (typeof container.scrollTo === "function") {
            container.scrollTo({
                top: container.scrollHeight,
                behavior: shouldReduceMotion ? "auto" : "smooth",
            });
        } else {
            container.scrollTop = container.scrollHeight;
        }
    }, [messages.length, isStreaming, shouldReduceMotion]);

    // ARCHITECT: новый поток снимает озвучку: прошлый ответ не должен читаться поверх нового.
    useEffect(() => {
        if (isStreaming) stopPlayback();
    }, [isStreaming]);

    // ARCHITECT: прокрутка живёт только внутри ленты: min-h-0 не даёт флекс-строке вырасти по контенту, и
    // страница остаётся высотой в окно, а шапка и поле ввода стоят на месте (§спец. 1).
    return (
        <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto px-3 py-6 md:px-6"
            aria-live="polite"
            aria-busy={isStreaming}
        >
            <div className="mx-auto flex max-w-3xl flex-col gap-4">
                {plan !== null && <LessonGoalCard plan={plan} />}
                {isResuming && <p className="text-xs text-[#f0f0f5]/40">{t("feed.resume")}</p>}
                {isLoading && messages.length === 0 && <FeedSkeleton />}

                {timeline.map((item) =>
                    item.kind === "divider" ? (
                        <LessonDivider
                            key={item.key}
                            edge={item.edge}
                            lesson={item.lesson}
                            at={item.at}
                        />
                    ) : (
                        <Fragment key={item.key}>
                            {item.dated.showDate && <ChatDateDivider at={item.dated.at} />}
                            <MessageGroup
                                group={item.dated.group}
                                session={session}
                                level={level}
                                voiceEnabled={voiceEnabled}
                                proPlan={proPlan}
                                animateLast={item.key === lastGroupKey}
                                streamingLast={isStreaming && item.key === lastGroupKey}
                                plan={plan}
                                terminal={terminal}
                                onQuizAnswered={onQuizAnswered}
                            />
                        </Fragment>
                    )
                )}

                {isStreaming && (
                    <div className="flex items-center gap-3 pl-11">
                        {(isAwaitingFirstText || isAwaitingFollowUp) && <TypingIndicator />}
                        <button type="button" onClick={onStop} className={RETRY_BUTTON}>
                            {t("feed.stop")}
                        </button>
                    </div>
                )}

                {error !== null && (
                    <div className="flex flex-col items-start gap-2 pl-11">
                        <p className="text-xs text-[#f0f0f5]/50">
                            {error === "limit" ? t("feed.limit") : t("feed.error")}
                        </p>
                        <button type="button" onClick={onRetry} className={RETRY_BUTTON}>
                            {t("feed.retry")}
                        </button>
                    </div>
                )}

                {messagesRemaining !== null && (
                    <p className="text-right text-[11px] tabular-nums text-[#f0f0f5]/30">
                        {t("feed.remaining", { count: messagesRemaining })}
                    </p>
                )}
            </div>
        </div>
    );
}
