// ARCHITECT: блок итогового хода: слова урока со статусами рисует клиент по данным сервера — до этого хода
// списка слов у него нет вовсе, поэтому подсказать урок ими нельзя (§16.6). Итог показывается ровно один раз:
// блок стоит на WRAP-сообщении, а новые ходы сервер в закрытый урок не принимает. Стиль — матовая карточка
// чата (§3.1, §12), без цветных заливок и новых эффектов.

import { useTranslation } from "react-i18next";
import type { ChatLessonPlan, ChatWordView } from "@/api/chat";

interface LessonWrapBlockProps {
    readonly words: readonly ChatWordView[];
    /** План урока: строка цели и правила; null — плана нет (старая сессия). */
    readonly plan?: ChatLessonPlan | null;
    /** Создание новой сессии с текущими репетитором и режимом; без обработчика кнопки нет. */
    readonly onNewLesson?: () => void;
}

const ROW =
    "flex items-baseline justify-between gap-3 border-b border-white/5 pb-2 last:border-0 last:pb-0";
const EYEBROW = "text-[11px] uppercase tracking-wider text-[#f0f0f5]/30";
const NEW_LESSON_BUTTON =
    "mt-4 flex min-h-11 w-full items-center justify-center rounded-xl bg-[#f0f0f5] px-5 text-sm font-medium text-black transition-colors hover:bg-white";

export function LessonWrapBlock({ words, plan = null, onNewLesson }: LessonWrapBlockProps) {
    const { t } = useTranslation("chat");

    if (words.length === 0) return null;

    const shown = words.filter((word) => word.status !== "hidden").length;
    const produced = words.filter((word) => word.status === "produced").length;

    return (
        <section
            aria-label={t("wrap.doneTitle")}
            className="w-full rounded-xl border border-white/5 bg-white/[0.02] p-4 md:max-w-[min(85%,70ch)]"
        >
            <p className={EYEBROW}>{t("wrap.doneTitle")}</p>

            {plan !== null && (
                <p className="mt-2 text-sm leading-relaxed text-[#f0f0f5]/70">
                    {plan.goal} {plan.rule}
                </p>
            )}

            <ul className="mt-3 flex flex-col gap-2">
                {words.map((word) => (
                    <li key={word.word} className={ROW}>
                        <span className="text-sm text-[#f0f0f5]">{word.word}</span>
                        <span className="ml-auto text-xs text-[#f0f0f5]/50">{word.meaning}</span>
                        <span className="shrink-0 text-[11px] text-[#f0f0f5]/40">
                            {t(`wrap.status.${word.status}`)}
                        </span>
                    </li>
                ))}
            </ul>

            <p className="mt-3 text-xs tabular-nums text-[#f0f0f5]/50">
                {t("wrap.progress", { shown, total: words.length, produced })}
            </p>

            <p className="mt-1 text-[11px] text-[#f0f0f5]/40">{t("wrap.dictionary")}</p>

            {onNewLesson && (
                <button type="button" onClick={onNewLesson} className={NEW_LESSON_BUTTON}>
                    {t("wrap.newLesson")}
                </button>
            )}
        </section>
    );
}
