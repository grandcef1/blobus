import { motion } from "framer-motion";

export interface ThinkingWavesProps {
    readonly active: boolean;
    readonly reducedMotion: boolean;
    readonly color: string;
}

// Симметричная огибающая сводит концы пучка в одну точку. Двигается фаза, края остаются на месте.
function curve(phase: number, amplitude: number) {
    return Array.from({ length: 97 }, (_, index) => {
        const x = index / 96;
        const y =
            28 + amplitude * Math.sin(Math.PI * x) ** 0.65 * Math.sin(8 * Math.PI * x + phase);
        return (index ? "L" : "M") + (268 * x).toFixed(2) + " " + y.toFixed(2);
    }).join(" ");
}

const paths = [10, 17, 24].map((amplitude, index) =>
    Array.from({ length: 9 }, (_, step) => curve((step * Math.PI) / 4 + index * 0.84, amplitude))
);

export function ThinkingWaves({ active, reducedMotion, color }: ThinkingWavesProps) {
    const moving = active && !reducedMotion;
    return (
        <svg
            data-testid="thinking-waves"
            aria-hidden="true"
            viewBox="0 0 268 56"
            data-moving={moving}
            vectorEffect="non-scaling-stroke"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            style={{ color, transform: "scale(1.38, 0.32)" }}
            fill="none"
            stroke="currentColor"
        >
            {paths.map((path, index) => (
                <motion.path
                    key={index}
                    d={path[0]!}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="1"
                    strokeOpacity={0.6 - index * 0.12}
                    animate={moving ? { d: path } : { d: path[0]! }}
                    transition={
                        moving
                            ? { duration: 2.8 + index * 0.3, repeat: Infinity, ease: "linear" }
                            : { duration: 0 }
                    }
                />
            ))}
        </svg>
    );
}
