// ARCHITECT: drawer истории урока — доступен из сцены тихой кнопкой. Только чтение: переключение сессии ведёт
// на её чат, а текущий урок показывается двумя строками без раскрытия тел карточек. Overlay — существующий
// примитив ui/sheet (Radix Dialog): ловушка фокуса, Esc и scrim приходят из него.
// ARCHITECT: список сессий читается общим хуком useSessions (порядок серверный), имя репетитора — из общего
// каталога блобатаров, режим — из словаря dashboard, дата — через Intl на текущем языке.

import { UserRound } from "lucide-react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { getBlobatarById } from "@/api/mocks/blobatars";
import { BlobatarAvatar } from "@/components/shared/BlobatarAvatar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { ChatFeedMessage } from "@/hooks/useChat";
import { useProfile } from "@/hooks/useProfile";
import { useSessions } from "@/hooks/useSessions";
import { getModeLabelKey } from "@/lib/sessionTitle";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";

interface StageHistoryDrawerProps {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly currentSessionId: string;
    readonly messages: readonly ChatFeedMessage[];
    /** Кнопка истории: на неё возвращается фокус при закрытии. */
    readonly triggerRef: RefObject<HTMLButtonElement | null>;
}

/** Строка списка: сессия и её строка урока — одна и та же матовая поверхность. */
const ROW =
    "flex min-h-11 w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 text-left text-sm text-[#f0f0f5]/70 transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";

interface SessionRow {
    readonly id: string;
    readonly tutorId: string;
    readonly mode: string;
    readonly date: string | number;
}

export function StageHistoryDrawer({
    open,
    onOpenChange,
    currentSessionId,
    messages,
    triggerRef,
}: StageHistoryDrawerProps) {
    const { t, i18n } = useTranslation("chat");
    const { t: tCommon } = useTranslation("common");
    const { t: tDashboard } = useTranslation("dashboard");
    const navigate = useNavigate();
    const sessions = useSessions();
    // ARCHITECT: автор реплики хранится в сообщении: смена репетитора сессии не меняет историю.
    // Аватар ученика берётся из профиля; старые реплики без автора получают нейтральную иконку.
    const { profile } = useProfile({ silent: true });
    const authUser = useAuthStore((state) => state.user);
    const avatarUrl = profile?.avatarUrl ?? null;
    // ARCHITECT: подпись буквы — имя, а без него почта: у части записей имени нет вовсе.
    const userLabel = authUser === null ? "" : authUser.name || authUser.email;
    const userInitial = (userLabel || "?").charAt(0).toUpperCase();

    // ARCHITECT: обе ветки приводятся к одной строке: различаются только источник репетитора и поля даты.
    const rows: readonly SessionRow[] =
        sessions.kind === "mock"
            ? sessions.sessions.map((session) => ({
                  id: session.id,
                  tutorId: session.repetitorId,
                  mode: session.learningMode,
                  date: session.lastActivityAt,
              }))
            : sessions.sessions.map((summary) => ({
                  id: summary.id,
                  tutorId: summary.tutorId,
                  mode: summary.mode,
                  date: summary.updatedAt,
              }));

    const modeLabel = (mode: string): string => {
        const key = getModeLabelKey(mode);
        return key === null ? mode : tDashboard(key);
    };

    const formatDate = (value: string | number): string =>
        new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(new Date(value));

    // ARCHITECT: переход закрывает drawer: сцена другой сессии открывается целиком, а не поверх панели.
    const openSession = (id: string): void => {
        onOpenChange(false);
        navigate(`/app/chat/${id}`);
    };

    // ARCHITECT: свёрнутые итоги карточек — только виды, без тел: разбор, задание, слово, итог.
    const cardKinds = (message: ChatFeedMessage): readonly string[] => {
        const kinds: string[] = [];
        if ((message.cards?.corrections.length ?? 0) > 0) kinds.push(tCommon("correction.title"));
        if (message.cards?.quiz != null) kinds.push(t("quiz.title"));
        if (message.cards?.vocabWord != null) kinds.push(t("vocabularyCard.newWord"));
        if (message.words.length > 0) kinds.push(t("wrap.doneTitle"));
        return kinds;
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                aria-describedby={undefined}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    triggerRef.current?.focus();
                }}
                className="w-full gap-0 rounded-2xl border-white/5 bg-white/[0.02] p-0 sm:max-w-md"
            >
                <SheetTitle className="shrink-0 px-5 pt-5 text-base">
                    {t("history.title")}
                </SheetTitle>

                <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-5">
                    <p className="mt-4 text-xs text-[#f0f0f5]/40">{t("history.sessions")}</p>
                    <div className="mt-2 flex flex-col gap-1.5">
                        {rows.map((row) => (
                            <button
                                key={row.id}
                                type="button"
                                data-testid="stage-history-session"
                                onClick={() => openSession(row.id)}
                                className={cn(
                                    ROW,
                                    row.id === currentSessionId && "border-white/15 text-[#f0f0f5]"
                                )}
                            >
                                <BlobatarAvatar
                                    id={row.tutorId}
                                    animated={false}
                                    className="size-6 bg-white/5"
                                />
                                <span className="min-w-0 flex-1 truncate">
                                    {getBlobatarById(row.tutorId)?.name ?? row.tutorId}
                                </span>
                                <span className="shrink-0 text-xs text-[#f0f0f5]/40">
                                    {modeLabel(row.mode)}
                                </span>
                                <span className="shrink-0 text-xs tabular-nums text-[#f0f0f5]/40">
                                    {formatDate(row.date)}
                                </span>
                            </button>
                        ))}
                    </div>

                    <p className="mt-5 text-xs text-[#f0f0f5]/40">{t("history.lesson")}</p>
                    {messages.length === 0 ? (
                        <p className="mt-2 text-sm text-[#f0f0f5]/40">{t("history.empty")}</p>
                    ) : (
                        <ul className="mt-2 flex flex-col gap-2">
                            {/* ARCHITECT: список реплик идёт от новых к старым: последняя реплика урока видна сверху. */}
                            {[...messages].reverse().map((message) => {
                                const kinds = cardKinds(message);

                                return (
                                    <li
                                        key={message.id}
                                        data-testid="stage-history-message"
                                        className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2"
                                    >
                                        <div className="flex gap-3">
                                            {/* ARCHITECT: аватар стороны слева: репетитор — блобатар, ученик —
                                                картинка профиля или матовый круг с буквой (§ ТЗ-18). */}
                                            <span
                                                data-testid="stage-history-avatar"
                                                className="shrink-0"
                                            >
                                                {message.role === "user" ? (
                                                    avatarUrl !== null ? (
                                                        <img
                                                            src={avatarUrl}
                                                            alt=""
                                                            className="size-8 rounded-full object-cover"
                                                        />
                                                    ) : (
                                                        <span className="flex size-8 items-center justify-center rounded-full bg-white/5 text-xs text-[#f0f0f5]/60">
                                                            {userInitial}
                                                        </span>
                                                    )
                                                ) : message.tutorId != null &&
                                                  getBlobatarById(message.tutorId) !== undefined ? (
                                                    <BlobatarAvatar
                                                        id={message.tutorId}
                                                        animated={false}
                                                        className="size-8 bg-white/5"
                                                    />
                                                ) : (
                                                    <UserRound
                                                        aria-hidden="true"
                                                        className="size-8 rounded-full bg-white/5 p-2 text-[#f0f0f5]/40"
                                                    />
                                                )}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs text-[#f0f0f5]/40">
                                                    {message.role === "user"
                                                        ? t("feed.you")
                                                        : t("settings.tutor")}
                                                </p>
                                                <p className="line-clamp-2 text-sm text-[#f0f0f5]/70">
                                                    {message.content}
                                                </p>
                                                {kinds.length > 0 && (
                                                    <p className="mt-1 text-xs text-[#f0f0f5]/40">
                                                        {kinds.join(" · ")}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
