// ARCHITECT: блок итогового хода: слова урока со статусами рисует клиент по данным сервера — до этого хода
// списка слов у него нет вовсе, поэтому подсказать урок ими нельзя (§16.6). Это информационное содержимое
// итогового сообщения: терминальное состояние (композер и кнопка «Новый урок») живёт в панели RealChatView,
// а не здесь. Стиль — матовая карточка чата (§3.1, §12), без цветных заливок и новых эффектов.
// ARCHITECT: карточка матовая и на всю ширину колонки: подпись — предложение, статусы и метрики тихие; цвет
// здесь только текстовый, подложек статусов нет.

import { useTranslation } from "react-i18next";
import type { ChatLessonPlan, ChatWordView } from "@/api/chat";
import { cn } from "@/lib/utils";

interface LessonWrapBlockProps {
    readonly words: readonly ChatWordView[];
    /** План урока: строка цели и правила; null — плана нет (старая сессия). */
    readonly plan?: ChatLessonPlan | null;
}

const CARD_SHELL = "w-full rounded-2xl border border-white/5 bg-white/[0.02] p-5";
const CARD_LABEL = "text-xs text-[#f0f0f5]/40";
const CARD_BODY = "text-sm leading-relaxed text-[#f0f0f5]/70";
const CARD_MUTED = "text-xs text-[#f0f0f5]/50";
const ROW =
    "flex items-baseline justify-between gap-3 border-b border-white/5 pb-2 last:border-0 last:pb-0";

export function LessonWrapBlock({ words, plan = null }: LessonWrapBlockProps) {
    const { t } = useTranslation("chat");

    if (words.length === 0) return null;

    const shown = words.filter((word) => word.status !== "hidden").length;
    const produced = words.filter((word) => word.status === "produced").length;

    return (
        <section aria-label={t("wrap.doneTitle")} className={CARD_SHELL}>
            <p className={CARD_LABEL}>{t("wrap.doneTitle")}</p>

            {plan !== null && (
                <p className={cn(CARD_BODY, "mt-2")}>{t("wrap.lead", { rule: plan.rule })}</p>
            )}

            <ul className="mt-3 flex flex-col gap-2">
                {words.map((word) => (
                    <li key={word.word} className={ROW}>
                        <span className="text-sm text-[#f0f0f5]">{word.word}</span>
                        <span className="ml-auto text-xs text-[#f0f0f5]/50">{word.meaning}</span>
                        <span className={cn(CARD_MUTED, "shrink-0")}>
                            {t(`wrap.status.${word.status}`)}
                        </span>
                    </li>
                ))}
            </ul>

            <p className={cn(CARD_MUTED, "mt-3 tabular-nums")}>
                {t("wrap.progress", { shown, total: words.length, produced })}
            </p>

            {/* ARCHITECT: тему следующего урока присылает сервер только в итоговом ходу: клиент её не выводит. */}
            {plan?.nextTopic ? (
                <p className={cn(CARD_MUTED, "mt-3")}>
                    {t("wrap.next", { topic: plan.nextTopic })}
                </p>
            ) : null}

            <p className={cn(CARD_MUTED, "mt-1")}>{t("wrap.dictionary")}</p>
        </section>
    );
}
