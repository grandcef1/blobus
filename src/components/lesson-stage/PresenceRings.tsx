// ARCHITECT: концентрические кольца Presence за персонажем: позади, aria-hidden, только
// transform и opacity — кольца не должны читаться как спиннер загрузки (stage-spec §6).

import { motion } from "framer-motion";

export interface PresenceRingsProps {
    readonly mode: "off" | "listening" | "thinking";
    readonly isStatic: boolean;
}

// ARCHITECT: базы колец и пульс утверждены ТЗ на сцену (1.10/1.25/1.50, +0.03). tokens.RINGS
// хранит другие значения (1.15/1.35/1.6), но tokens.ts вне списка файлов этой задачи.
const RING_BASES = [1.1, 1.25, 1.5] as const;
const RING_PULSE = 0.03;
const RING_OPACITY = { min: 0.45, max: 0.9 } as const;
const RING_DURATION_S = 6;
const RING_DELAY_STEP_S = 2;

const RING_COUNT: Record<PresenceRingsProps["mode"], number> = {
    off: 0,
    listening: 2,
    thinking: 3,
};

export function PresenceRings({ mode, isStatic }: PresenceRingsProps) {
    if (mode === "off") return null;

    return (
        <div className="pointer-events-none absolute inset-0 scale-y-75" aria-hidden="true">
            {RING_BASES.slice(0, RING_COUNT[mode]).map((base, index) => (
                <motion.div
                    key={base}
                    className="absolute inset-0 rounded-full border border-white/5"
                    animate={
                        isStatic
                            ? { scale: base, opacity: RING_OPACITY.min }
                            : {
                                  scale: [base, base + RING_PULSE, base],
                                  opacity: [RING_OPACITY.min, RING_OPACITY.max, RING_OPACITY.min],
                              }
                    }
                    transition={
                        isStatic
                            ? { duration: 0 }
                            : {
                                  duration: RING_DURATION_S,
                                  repeat: Infinity,
                                  ease: "easeInOut",
                                  delay: index * RING_DELAY_STEP_S,
                              }
                    }
                />
            ))}
        </div>
    );
}
