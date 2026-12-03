// ARCHITECT: заголовок чата. Высота h-14 на телефоне и md:h-16 на широком экране: выше md есть
// место под вторую строку. Заголовок усечён (min-w-0 + truncate), иначе длинная тема выдавливает
// кнопки. Бейдж прогресса скрыт ниже sm и обесцвечен: на 360px он отнимал место у темы.
// ARCHITECT: шапка не мутирует сессию сама — обновление и удаление уходят наверх через onUpdated
// и onDeleted, поэтому состояние живёт в одном месте (ChatPage) и сайдбар видит те же данные.
// ARCHITECT: readOnly переводит шапку в режим просмотра — демо-окно лендинга показывает тот же
// заголовок, но без меню и прогресса: пример урока не должен выглядеть управляемым.

import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CHROME_BAR_RADIUS, CHROME_GLASS } from "@/components/shared/chromeSurface";
import { getBlobatarById } from "@/api/mocks/blobatars";
import { MOCK_LEARNING_MODES } from "@/api/mocks/repetitors";
import { BlobatarAvatar } from "@/components/shared/BlobatarAvatar";
import { ProgressBar } from "@/components/shared/ProgressBar";
import { SessionActionsMenu } from "./header/SessionActionsMenu";
import { SessionSettingsMenu } from "./header/SessionSettingsMenu";
import type { SessionActions } from "./header/sessionActions";
import type { EnhancedChatSession } from "@/types/session";

interface ChatHeaderProps {
    session: EnhancedChatSession;
    /** Режим просмотра: только аватар, тема и подпись, без меню и прогресса. */
    readOnly?: boolean;
    /** Подпись под заголовком: у реальной сессии это режим — имя уже в самом заголовке. */
    subtitle?: string;
    /** Действия сессии: их выполняет страница. Не переданы — меню в шапке не показывается. */
    actions?: SessionActions;
    /** false — полосы прогресса нет: у реальной сессии прогресс не считается (в сводке его нет). */
    showProgress?: boolean;
    /** Слова урока: показано из общего числа. Числа считает сервер; null — счётчик не показывается. */
    wordsIntroduced?: number | null;
    wordsTotal?: number | null;
    /** Слова, употреблённые учеником сами: отдельный смысл от «показано»; null — счётчик скрыт. */
    wordsProduced?: number | null;
    /** Остаток ходов урока: считает сервер; null — данных нет и счётчик скрыт. */
    turnsLeft?: number | null;
    /** Остаток сообщений дня: null — лимита нет, счётчик не показывается. */
    messagesLeft?: number | null;
}

export function ChatHeader({
    session,
    readOnly = false,
    subtitle,
    actions,
    showProgress = true,
    wordsIntroduced = null,
    wordsTotal = null,
    wordsProduced = null,
    turnsLeft = null,
    messagesLeft = null,
}: ChatHeaderProps) {
    const { t } = useTranslation("chat");
    const repetitor = getBlobatarById(session.repetitorId);
    const mode = MOCK_LEARNING_MODES.find((item) => item.id === session.learningMode);

    const { completedLessons, totalLessons } = session.progress;
    const percent = totalLessons > 0 ? (completedLessons / totalLessons) * 100 : 0;
    const showMenus = !readOnly && actions !== undefined;
    const withProgress = !readOnly && showProgress;
    // ARCHITECT: счётчики тихие и только серверные: ниже sm они скрываются вместе с бейджем прогресса, чтобы
    // не отнимать место у темы, а без данных не показываются вовсе (§ ТЗ-8). Слово «показано» и «употреблено» —
    // разные смыслы, поэтому три подписи и остаток сообщений стоят отдельными строками.
    const withCounters =
        !readOnly &&
        (wordsTotal !== null ||
            wordsProduced !== null ||
            turnsLeft !== null ||
            messagesLeft !== null);

    return (
        <motion.header
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
                "mx-2 mt-2 mb-2 flex h-14 shrink-0 items-center justify-between gap-3 px-4 md:h-16 md:px-6",
                CHROME_GLASS,
                CHROME_BAR_RADIUS
            )}
        >
            <div className="flex min-w-0 items-center gap-3">
                <BlobatarAvatar id={session.repetitorId} className="size-8" />

                <div className="min-w-0">
                    <h1 className="truncate text-sm font-semibold text-[#f0f0f5]">
                        {session.title}
                    </h1>
                    <p className="truncate text-xs text-[#f0f0f5]/40">
                        {subtitle ?? `${repetitor?.name} · ${mode?.label}`}
                    </p>
                </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                {withProgress && (
                    <div className="hidden items-center gap-2 sm:flex">
                        <span className="text-[11px] tabular-nums text-[#f0f0f5]/40">
                            {completedLessons}/{totalLessons}
                        </span>
                        <ProgressBar value={percent} className="w-20" />
                    </div>
                )}

                {withCounters && (
                    <div className="hidden items-center gap-3 sm:flex">
                        {wordsTotal !== null && (
                            <span className="text-xs tabular-nums text-[#f0f0f5]/40">
                                {t("header.wordsShown", {
                                    shown: wordsIntroduced ?? 0,
                                    total: wordsTotal,
                                })}
                            </span>
                        )}
                        {wordsProduced !== null && (
                            <span className="text-xs tabular-nums text-[#f0f0f5]/40">
                                {t("header.wordsProduced", { count: wordsProduced })}
                            </span>
                        )}
                        {turnsLeft !== null && (
                            <span className="text-xs tabular-nums text-[#f0f0f5]/40">
                                {t("header.turnsLeft", { count: turnsLeft })}
                            </span>
                        )}
                        {messagesLeft !== null && (
                            <span className="text-xs tabular-nums text-[#f0f0f5]/40">
                                {t("header.messagesLeft", { count: messagesLeft })}
                            </span>
                        )}
                    </div>
                )}

                {showMenus && <SessionSettingsMenu session={session} actions={actions} />}
                {showMenus && <SessionActionsMenu session={session} actions={actions} />}
            </div>
        </motion.header>
    );
}
