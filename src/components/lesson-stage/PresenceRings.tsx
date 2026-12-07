// ARCHITECT: концентрические кольца Presence за персонажем: позади, aria-hidden, только transform и
// opacity — кольца не должны читаться как спиннер загрузки (stage-spec §6). Радиусы, прозрачность и
// ритм поворота живут в tokens.ts, компонент их только читает.

import { AnimatePresence, motion } from "framer-motion";

import { RINGS } from "@/lib/lesson-stage/tokens";

export interface PresenceRingsProps {
    readonly mode: "off" | "listening" | "thinking";
    readonly isStatic: boolean;
}

const RING_COUNT: Record<PresenceRingsProps["mode"], number> = {
    off: 0,
    listening: 2,
    thinking: 3,
};

export function PresenceRings({ mode, isStatic }: PresenceRingsProps) {
    const count = RING_COUNT[mode];
    const quiet = mode === "listening" ? RINGS.listeningScale : 1;

    return (
        <AnimatePresence>
            {count > 0 && (
                <motion.div
                    key={mode}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 scale-y-90"
                    initial={isStatic ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                        duration: isStatic ? 0 : RINGS.fadeMs / 1000,
                        ease: "easeInOut",
                    }}
                >
                    {RINGS.radii.slice(0, count).map((radius, index) => (
                        <motion.div
                            key={radius}
                            data-testid="presence-ring"
                            className="absolute inset-0 rounded-full border-white"
                            style={{ borderWidth: RINGS.borderPx, borderStyle: "solid" }}
                            animate={
                                isStatic
                                    ? { scale: radius, opacity: RINGS.opacityMin * quiet }
                                    : {
                                          scale: [radius, radius * RINGS.pulseScale, radius],
                                          opacity: [
                                              RINGS.opacityMin * quiet,
                                              RINGS.opacityMax * quiet,
                                              RINGS.opacityMin * quiet,
                                          ],
                                          rotate: [0, (index % 2 === 0 ? 1 : -1) * 360],
                                      }
                            }
                            transition={
                                isStatic
                                    ? { duration: 0 }
                                    : {
                                          scale: {
                                              duration: RINGS.pulseDuration / 1000,
                                              repeat: Infinity,
                                              ease: "easeInOut",
                                              delay: (index * RINGS.delayStepMs) / 1000,
                                          },
                                          opacity: {
                                              duration: RINGS.pulseDuration / 1000,
                                              repeat: Infinity,
                                              ease: "easeInOut",
                                              delay: (index * RINGS.delayStepMs) / 1000,
                                          },
                                          rotate: {
                                              duration: RINGS.rotationDuration[index],
                                              repeat: Infinity,
                                              ease: "linear",
                                          },
                                      }
                            }
                        />
                    ))}
                </motion.div>
            )}
        </AnimatePresence>
    );
}
