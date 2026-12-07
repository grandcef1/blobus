// ARCHITECT: тонкая полоса-chrome над сценой: имя репетитора, цель, правило, счётчики и линия прогресса.
// Это chrome, поэтому допущен backdrop-blur (§3.5); содержимое-карточки сцены остаются матовыми.

import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { DURATIONS, EASE } from "@/lib/lesson-stage/tokens";

export interface StageProgressProps {
    readonly tutorName: string;
    readonly goal: string;
    readonly rule: string;
    readonly wordsLearned: number;
    readonly messagesLeft: number | null;
    readonly completion: number;
}

export function StageProgress({
    tutorName,
    goal,
    rule,
    wordsLearned,
    messagesLeft,
    completion,
}: StageProgressProps) {
    const { t } = useTranslation("chat");
    const shouldReduceMotion = useReducedMotion();

    return (
        <section className="rounded-2xl border border-white/5 bg-white/[0.02] px-5 py-3 backdrop-blur">
            <div className="flex items-center gap-3 text-sm">
                <span className="shrink-0 font-medium text-[#f0f0f5]">{tutorName}</span>
                <span className="min-w-0 flex-1 truncate text-[#f0f0f5]/70">{goal}</span>
                <span className="hidden shrink-0 text-xs text-[#f0f0f5]/50 sm:inline">
                    {t("plan.rule", { rule })}
                </span>
                {wordsLearned > 0 && (
                    <span className="shrink-0 text-xs tabular-nums text-[#f0f0f5]/50">
                        {t("header.wordsProduced", { count: wordsLearned })}
                    </span>
                )}
                {messagesLeft !== null && (
                    <span className="shrink-0 text-xs tabular-nums text-[#f0f0f5]/50">
                        {t("header.messagesLeft", { count: messagesLeft })}
                    </span>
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
