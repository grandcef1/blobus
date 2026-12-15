import { motion } from "framer-motion";
import { BLOB_OUTLINE } from "@/components/shared/blobOutline";

// ARCHITECT: контуры повторяют рисунок Hero, цвет задаёт текущий репетитор.
const contours = Array.from({ length: 15 }, (_, index) => index);
const breathingOutline =
    "M 0 -165 C 86 -163 184 -60 184 7 C 184 85 88 161 12 161 C -98 161 -183 90 -183 7 C -183 -57 -100 -170 0 -165 Z";

export interface ThinkingWavesProps {
    readonly active: boolean;
    readonly reducedMotion: boolean;
    readonly color: string;
}

export function ThinkingWaves({ active, reducedMotion, color }: ThinkingWavesProps) {
    const moving = active && !reducedMotion;
    return (
        <svg
            data-testid="thinking-waves"
            aria-hidden="true"
            viewBox="-250 -250 500 500"
            data-moving={moving}
            vectorEffect="non-scaling-stroke"
            preserveAspectRatio="xMidYMid meet"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            style={{ color }}
            fill="none"
            stroke="currentColor"
        >
            {contours.map((index) => (
                <motion.path
                    key={index}
                    d={BLOB_OUTLINE}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="0.8"
                    strokeOpacity={0.19 * (1 - index / 15) ** 1.55}
                    transform={`rotate(${index * 3 - 5}) scale(${1.08 + index * 0.07})`}
                    style={{ transformOrigin: "0px 0px" }}
                    initial={moving ? { opacity: 0 } : false}
                    animate={
                        moving
                            ? { d: [BLOB_OUTLINE, breathingOutline, BLOB_OUTLINE], opacity: 1 }
                            : { d: BLOB_OUTLINE, opacity: 1 }
                    }
                    transition={
                        moving
                            ? {
                                  d: {
                                      duration: 4,
                                      repeat: Infinity,
                                      ease: "easeInOut",
                                      delay: index * 0.08,
                                  },
                                  opacity: { duration: 0.6, delay: index * 0.035, ease: "easeOut" },
                              }
                            : { duration: 0 }
                    }
                />
            ))}
        </svg>
    );
}
