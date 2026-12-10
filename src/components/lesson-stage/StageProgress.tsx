// ARCHITECT: тонкая полоса-chrome над сценой: три визуально отдельных блока — кто ведёт урок, цель с правилом
// и остаток сообщений, разделённые тонкими вертикальными линиями. Полоса матовая (CHROME_SURFACE): тот же
// near-black, что у острова сайдбара и мобильной шапки, поэтому палитра не дрейфует от подложки; карточки
// сцены остаются матовыми.
// ARCHITECT: на 360 разделители скрываются, а блок цели переносится на вторую строку целиком — порядок
// чтения сохраняется, горизонтального скролла нет. Прогресс урока показывает флажок на тонком треке: линия
// заполнения без чисел, а не отдельный индикатор (§ ТЗ-23).

import type { RefObject } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Flag, History } from "lucide-react";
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

/** Трек прогресса: линия под содержимым полосы, а не индикатор с числами. */
const TRACK = "relative mt-2 h-4";
const TRACK_LINE =
    "absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/5";
const TRACK_FILL = "h-full origin-left rounded-full bg-white/20";
const TRACK_FLAG =
    "absolute top-1/2 flex size-3 -translate-x-1/2 -translate-y-1/2 items-center justify-center text-[#f0f0f5]/50";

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
    // ARCHITECT: completion приходит из серверной границы 0..1, но трек не должен выехать за края полосы.
    const progress = Math.min(1, Math.max(0, completion));
    const move = shouldReduceMotion
        ? { duration: 0 }
        : { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift };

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

            {/* ARCHITECT: прогресс — флажок на тонком треке: заполнение растёт вместе с completion, а флажок
                отмечает текущее место урока. Роль progressbar, а не img: картинкой в сцене остаётся только
                персонаж, иначе селекторы сцены ловят индикатор (§ ТЗ-23). */}
            <div
                role="progressbar"
                aria-label={t("progress.flagLabel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
                data-testid="stage-progress"
                className={TRACK}
            >
                <div className={TRACK_LINE} aria-hidden="true">
                    <motion.div
                        className={TRACK_FILL}
                        initial={false}
                        animate={{ scaleX: progress }}
                        transition={move}
                    />
                </div>
                <motion.span
                    aria-hidden="true"
                    data-testid="stage-progress-flag"
                    className={TRACK_FLAG}
                    initial={false}
                    animate={{ left: `${progress * 100}%` }}
                    transition={move}
                >
                    <Flag className="size-3" />
                </motion.span>
            </div>
        </section>
    );
}
