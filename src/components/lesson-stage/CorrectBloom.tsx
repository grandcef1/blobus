// ARCHITECT: одноразовый bloom верного ответа: два волосяных изумрудных кольца и короткий тинт — только
// transform и opacity, поэтому раскладка карточки не дёргается. Показ живёт 700 ms и размонтируется сам;
// при reduced-motion остаётся статичный тинт без масштаба (§7.2).

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

/** Срок показа: один импульс по свежему верному ответу, а не состояние карточки. */
const BLOOM_MS = 700;

interface CorrectBloomProps {
    /** Признак верного ответа: bloom играет по фронту false→true и на монтировании с true. */
    readonly active: boolean;
}

const RING = "absolute inset-0 rounded-xl border";
const TINT = "absolute inset-0 rounded-xl bg-emerald-300/[0.05]";

export function CorrectBloom({ active }: CorrectBloomProps) {
    const shouldReduceMotion = useReducedMotion();
    // ARCHITECT: показ — производное «взведён и ещё не отыграл»: сброс идёт на рендере, а не в теле эффекта,
    // потому что синхронный setState в эффекте даёт лишний кадр (тот же приём в useCelebration).
    const [playing, setPlaying] = useState(active);
    const [lastActive, setLastActive] = useState(active);

    if (lastActive !== active) {
        setLastActive(active);
        if (active) setPlaying(true);
    }

    useEffect(() => {
        if (!playing) return;

        const timer = window.setTimeout(() => setPlaying(false), BLOOM_MS);

        return () => window.clearTimeout(timer);
    }, [playing]);

    if (!playing) return null;

    return (
        <span
            data-testid="correct-bloom"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
        >
            {shouldReduceMotion ? (
                <span className={cn(TINT, "opacity-[0.08]")} />
            ) : (
                <>
                    <motion.span
                        className={cn(RING, "border-emerald-300/40")}
                        initial={{ scale: 1, opacity: 0.5 }}
                        animate={{ scale: 1.06, opacity: 0 }}
                        transition={{ duration: 0.65, ease: "easeOut" }}
                    />
                    <motion.span
                        className={cn(RING, "border-emerald-300/25")}
                        initial={{ scale: 1, opacity: 0.5 }}
                        animate={{ scale: 1.06, opacity: 0 }}
                        transition={{ duration: 0.65, ease: "easeOut", delay: 0.12 }}
                    />
                    <motion.span
                        className={TINT}
                        initial={{ opacity: 0.6 }}
                        animate={{ opacity: 0 }}
                        transition={{ duration: 0.6, ease: "easeOut" }}
                    />
                </>
            )}
        </span>
    );
}
