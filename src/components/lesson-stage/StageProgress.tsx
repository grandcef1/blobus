// ARCHITECT: тонкая полоса-chrome над сценой: три визуально отдельных блока — кто ведёт урок, цель с правилом
// и остаток сообщений, разделённые тонкими вертикальными линиями. Это chrome, поэтому допущен backdrop-blur
// (§3.5); содержимое-карточки сцены остаются матовыми.
// ARCHITECT: на 360 разделители скрываются, а блок цели переносится на вторую строку целиком — порядок
// чтения сохраняется, горизонтального скролла нет.

import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { DURATIONS, EASE } from "@/lib/lesson-stage/tokens";

export interface StageProgressProps {
    readonly tutorName: string;
    readonly goal: string;
    readonly rule: string;
    readonly messagesLeft: number | null;
    readonly completion: number;
}

/** Тонкий разделитель блоков: линия, а не рамка вокруг каждого блока. */
const DIVIDER = "hidden h-4 w-px shrink-0 bg-white/5 md:block";

export function StageProgress({
    tutorName,
    goal,
    rule,
    messagesLeft,
    completion,
}: StageProgressProps) {
    const { t } = useTranslation("chat");
    const shouldReduceMotion = useReducedMotion();

    return (
        <section className="rounded-2xl border border-white/5 bg-white/[0.02] px-5 py-3 backdrop-blur">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="shrink-0 font-medium text-[#f0f0f5]">{tutorName}</span>
                <span className={DIVIDER} aria-hidden="true" />
                {/* ARCHITECT: на 360 блок цели уходит на вторую строку целиком (basis-full), на десктопе он
                    растягивается между соседями; на md:contents снимает обёртку, чтобы чип правила стоял в ряд. */}
                <span className="order-last flex min-w-0 basis-full items-center gap-3 md:order-none md:contents">
                    <span className="min-w-0 flex-1 truncate text-[#f0f0f5]/70">{goal}</span>
                    <span className="max-w-[45%] shrink-0 truncate rounded-full bg-white/[0.03] px-2.5 py-0.5 text-xs text-[#f0f0f5]/50">
                        {t("plan.rule", { rule })}
                    </span>
                </span>
                {messagesLeft !== null && (
                    <>
                        <span className={DIVIDER} aria-hidden="true" />
                        <span className="ml-auto shrink-0 text-xs text-[#f0f0f5]/50 md:ml-0">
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
