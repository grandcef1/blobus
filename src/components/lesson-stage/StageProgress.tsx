import type { RefObject } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Flag, History } from "lucide-react";
import { useTranslation } from "react-i18next";

import { DURATIONS, EASE } from "@/lib/lesson-stage/tokens";

export interface StageProgressProps {
    readonly tutorName: string;
    readonly goal: string;
    readonly rule: string;
    readonly messagesLeft: number | null;
    readonly completion: number;
    /** Открыть drawer истории урока. */
    readonly onOpenHistory: () => void;
    /** Триггер истории: на него возвращается фокус при закрытии drawer (шаг 2). */
    readonly historyButtonRef?: RefObject<HTMLButtonElement | null>;
}

const HISTORY_BUTTON =
    "flex size-11 shrink-0 items-center justify-center rounded-xl text-white/60 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:bg-white/10 motion-reduce:transition-none";

// ARCHITECT: на desktop левый край полосы выровнен с колонкой сцены, а z-30 оставляет её под сайдбаром.
const STRIP_GEOMETRY =
    "bg-black px-1 sm:px-4 md:fixed md:top-2 md:right-2 md:z-30 md:left-[calc(var(--sidebar-width,300px)+24px)] lg:pb-2";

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
    const ruleLabel = t("plan.rule", { rule });
    // ARCHITECT: completion приходит из серверной границы 0..1, но трек не должен выехать за края полосы.
    const progress = Math.min(1, Math.max(0, completion));
    const move = shouldReduceMotion
        ? { duration: 0 }
        : { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift };

    return (
        <section data-testid="stage-strip" className={STRIP_GEOMETRY}>
            <div className="flex flex-wrap items-center gap-x-3 text-sm">
                <span className="max-w-1/3 truncate font-medium">{tutorName}</span>
                <span className="min-w-0 flex-1 truncate text-white/60" title={goal}>
                    {goal}
                </span>
                <div className="order-last flex min-w-0 basis-full items-center gap-3 text-xs text-white/60 lg:order-none lg:max-w-1/2 lg:basis-auto">
                    <span className="min-w-0 flex-1 truncate" title={ruleLabel}>
                        {ruleLabel}
                    </span>
                    {messagesLeft !== null && (
                        <span className="shrink-0">
                            {t("header.messagesRemaining")}{" "}
                            <span className="tabular-nums text-white/70">{messagesLeft}</span>
                        </span>
                    )}
                </div>
                <button
                    ref={historyButtonRef}
                    type="button"
                    data-testid="stage-history-button"
                    aria-label={t("history.open")}
                    onClick={onOpenHistory}
                    className={HISTORY_BUTTON}
                >
                    <History className="size-4" aria-hidden="true" />
                </button>
            </div>

            <div
                role="progressbar"
                aria-label={t("progress.flagLabel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
                data-testid="stage-progress"
                className="relative mt-1 flex h-4 items-center gap-2"
            >
                <div className="relative h-0.5 flex-1 rounded-full bg-white/5" aria-hidden="true">
                    <motion.div
                        className="h-full origin-left rounded-full bg-white/20"
                        initial={false}
                        animate={{ scaleX: progress }}
                        transition={move}
                    />
                    <motion.span
                        data-testid="stage-progress-dot"
                        className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/45"
                        initial={false}
                        animate={{ left: `${progress * 100}%` }}
                        transition={move}
                    />
                </div>
                <Flag
                    aria-hidden="true"
                    data-testid="stage-progress-flag"
                    className="size-3 shrink-0 text-white/45"
                />
            </div>
        </section>
    );
}
