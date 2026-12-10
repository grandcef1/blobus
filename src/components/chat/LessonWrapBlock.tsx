// ARCHITECT: итоговая карточка — сводка урока: частые ошибки, употреблённые слова и счётчики. Статусов слов и
// полного списка слов здесь нет: раскрытие слов заменено сводкой (§ ТЗ-18). Это информационное содержимое
// итогового сообщения: терминальное состояние (композер и кнопка «Новый урок») живёт в панели RealChatView,
// а не здесь. Стиль — матовая карточка чата (§3.1, §12), без цветных заливок и новых эффектов.

import { useTranslation } from "react-i18next";
import type { ChatLessonPlan } from "@/api/chat";
import type { StageWrapSummary } from "@/lib/lesson-stage/contract";
import { cn } from "@/lib/utils";

interface LessonWrapBlockProps {
    /** Сводка урока: топ ошибок, употреблённые слова и счётчики — считает сервер (§ ТЗ-18). */
    readonly summary: StageWrapSummary;
    /** План урока: строка цели и правила; null — плана нет (старая сессия). */
    readonly plan?: ChatLessonPlan | null;
}

const CARD_SHELL = "w-full rounded-2xl border border-white/5 bg-white/[0.02] p-5";
const CARD_LABEL = "text-xs text-[#f0f0f5]/40";
const CARD_BODY = "text-sm leading-relaxed text-[#f0f0f5]/70";
const CARD_MUTED = "text-xs text-[#f0f0f5]/50";
const ROW =
    "flex items-baseline justify-between gap-3 border-b border-white/5 pb-2 last:border-0 last:pb-0";

export function LessonWrapBlock({ summary, plan = null }: LessonWrapBlockProps) {
    const { t } = useTranslation("chat");

    return (
        <section aria-label={t("wrap.doneTitle")} className={CARD_SHELL}>
            <p className={CARD_LABEL}>{t("wrap.doneTitle")}</p>

            {plan !== null && (
                <p className={cn(CARD_BODY, "mt-2")}>{t("wrap.lead", { rule: plan.rule })}</p>
            )}

            {/* ARCHITECT: частые ошибки — строками «правило + счётчик»; пусто — одна тихая строка. */}
            <p className={cn(CARD_LABEL, "mt-4")}>{t("wrap.errorsTitle")}</p>
            {summary.topErrors.length === 0 ? (
                <p className={cn(CARD_MUTED, "mt-2")}>{t("wrap.noErrors")}</p>
            ) : (
                <ul className="mt-2 flex flex-col gap-2">
                    {summary.topErrors.map((error) => (
                        <li key={error.rule} className={ROW}>
                            <span className="text-sm text-[#f0f0f5]">{error.rule}</span>
                            <span className={cn(CARD_MUTED, "shrink-0 tabular-nums")}>
                                {error.count}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            {/* ARCHITECT: новые слова — только употреблённые учеником; пусто — одна тихая строка. */}
            <p className={cn(CARD_LABEL, "mt-4")}>{t("wrap.wordsTitle")}</p>
            {summary.producedWords.length === 0 ? (
                <p className={cn(CARD_MUTED, "mt-2")}>{t("wrap.noProduced")}</p>
            ) : (
                <ul className="mt-2 flex flex-col gap-2">
                    {summary.producedWords.map((word) => (
                        <li key={word.word} className={ROW}>
                            <span className="text-sm text-[#f0f0f5]">{word.word}</span>
                            <span className="ml-auto text-xs text-[#f0f0f5]/50">
                                {word.meaning}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            <p className={cn(CARD_MUTED, "mt-3 tabular-nums")}>
                {t("wrap.counters", {
                    introduced: summary.introduced,
                    produced: summary.produced,
                    turns: summary.turns,
                })}
            </p>

            {/* ARCHITECT: тему следующего урока присылает сервер только в итоговом ходу: клиент её не выводит. */}
            {plan?.nextTopic ? (
                <p className={cn(CARD_MUTED, "mt-3")}>
                    {t("wrap.next", { topic: plan.nextTopic })}
                </p>
            ) : null}
        </section>
    );
}
