// ARCHITECT: тонкая полоса-chrome над сценой: три визуально отдельных блока — кто ведёт урок, цель с правилом
// и остаток сообщений, разделённые тонкими вертикальными линиями. Полоса матовая (CHROME_SURFACE): тот же
// near-black, что у острова сайдбара и мобильной шапки, поэтому палитра не дрейфует от подложки; карточки
// сцены остаются матовыми.
// ARCHITECT: на 360 разделители скрываются, а блок цели переносится на вторую строку целиком — порядок
// чтения сохраняется, горизонтального скролла нет.

import type { RefObject } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { History } from "lucide-react";
import { useTranslation } from "react-i18next";

import { CHROME_RADIUS, CHROME_SURFACE } from "@/lib/chrome";
import { DURATIONS, EASE } from "@/lib/lesson-stage/tokens";
import { cn } from "@/lib/utils";

export interface StageProgressProps {
    readonly tutorName: string;
    readonly goal: string;
    readonly rule: string;
    readonly messagesLeft: number | null;
    readonly completion: number;
    /** Открыть drawer истории урока: тихая icon-кнопка слева от остатка сообщений. */
    readonly onOpenHistory: () => void;
    /** Триггер истории: на него возвращается фокус при закрытии drawer (шаг 2). */
    readonly historyButtonRef?: RefObject<HTMLButtonElement | null>;
}

/** Тихая icon-кнопка полосы: тач-таргет 44 px, отдельной плашки нет. */
const HISTORY_BUTTON =
    "ml-auto flex size-11 shrink-0 items-center justify-center rounded-xl text-[#f0f0f5]/40 transition-colors hover:text-[#f0f0f5]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]/60 md:ml-0";

/** Тонкий разделитель блоков: линия, а не рамка вокруг каждого блока. */
const DIVIDER = "hidden h-4 w-px shrink-0 bg-white/5 md:block";

// ARCHITECT: на desktop полоса вынесена из потока (fixed) и встаёт на общей с островом сайдбара линии: тот же
// top 8px, правый зазор 8px и левый край выровнен с контентной колонкой (кромка острова 8px + 16px воздух =
// --sidebar-width + 24px), поэтому угол соединения читается частью острова. z-30 — ниже острова (z-40).
// На mobile полоса остаётся в контенте, как была.
const STRIP_GEOMETRY =
    "px-5 py-3 md:fixed md:top-2 md:right-2 md:z-30 md:left-[calc(var(--sidebar-width,300px)+24px)]";

export function StageProgress({
    tutorName,
    goal,
    rule,
    messagesLeft,
    completion,
    onOpenHistory,
    historyButtonRef,
}: StageProgressProps) {
    const { t } = useTranslation("chat");
    const shouldReduceMotion = useReducedMotion();

    return (
        <section
            data-testid="stage-strip"
            className={cn(
                CHROME_SURFACE,
                CHROME_RADIUS.strip,
                CHROME_RADIUS.stripConnected,
                STRIP_GEOMETRY
            )}
        >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="shrink-0 font-medium text-[#f0f0f5]">{tutorName}</span>
                <span className={DIVIDER} aria-hidden="true" />
                {/* ARCHITECT: на 360 блок цели уходит на вторую строку целиком (basis-full), на десктопе он
                    растягивается между соседями; на md:contents снимает обёртку, чтобы правило стояло в ряд. */}
                <span className="order-last flex min-w-0 basis-full items-center gap-3 md:order-none md:contents">
                    <span className="min-w-0 flex-1 truncate text-[#f0f0f5]/70">{goal}</span>
                    <span className="max-w-[45%] shrink-0 truncate text-xs text-[#f0f0f5]/50">
                        {t("plan.rule", { rule })}
                    </span>
                </span>
                <button
                    ref={historyButtonRef}
                    type="button"
                    data-testid="stage-history-button"
                    aria-label={t("history.open")}
                    onClick={onOpenHistory}
                    className={HISTORY_BUTTON}
                >
                    <History className="size-5" aria-hidden="true" />
                </button>
                {messagesLeft !== null && (
                    <>
                        <span className={DIVIDER} aria-hidden="true" />
                        <span className="shrink-0 text-xs text-[#f0f0f5]/50">
                            {t("header.messagesRemaining")}{" "}
                            <span className="tabular-nums text-[#f0f0f5]/70">{messagesLeft}</span>
                        </span>
                    </>
                )}
            </div>

            <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-white/5">
                <motion.div
                    className="h-full origin-left rounded-full bg-[#f0f0f5]/20"
                    animate={{ scaleX: completion }}
                    transition={
                        shouldReduceMotion
                            ? { duration: 0 }
                            : { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift }
                    }
                />
            </div>
        </section>
    );
}
