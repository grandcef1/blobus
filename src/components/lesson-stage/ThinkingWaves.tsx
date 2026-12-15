import { motion } from "framer-motion";

import { dialogueStrands } from "@/components/landing/how-it-works/visuals/dialogueStrands";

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
            viewBox="0 0 260 180"
            data-moving={moving}
            vectorEffect="non-scaling-stroke"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            style={{ color, transform: "scale(1.38, 0.6)" }}
            fill="none"
            stroke="currentColor"
        >
            {dialogueStrands.map(({ frames, opacity }, index) => (
                <motion.path
                    key={index}
                    d={frames[0]!}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="1"
                    strokeOpacity={opacity}
                    animate={moving ? { d: frames } : { d: frames[0]! }}
                    transition={
                        moving
                            ? { duration: 6.4, repeat: Infinity, ease: "easeInOut" }
                            : { duration: 0 }
                    }
                />
            ))}
        </svg>
    );
}
