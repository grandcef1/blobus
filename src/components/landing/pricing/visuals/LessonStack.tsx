import { motion, useReducedMotion } from "framer-motion";
interface LessonStackProps {
    count: number;
}
export function LessonStack({ count }: LessonStackProps) {
    const reduced = useReducedMotion();
    return (
        <svg
            viewBox="0 0 146 108"
            className="h-20 w-24 shrink-0 text-[#f0f0f5] sm:h-24 sm:w-32"
            aria-hidden="true"
        >
            {Array.from({ length: count }, (_, i) => {
                const offset = count === 1 ? 0 : i / (count - 1) - 0.5;
                const front = i === count - 1;
                return (
                    <motion.g
                        key={i}
                        initial={reduced ? false : { x: 0, y: 0 }}
                        whileInView={{ x: offset * 48, y: offset * -18 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.55, ease: "easeOut" }}
                    >
                        <g transform={`rotate(${-16 + offset * 24} 73 54)`}>
                            <rect
                                x="45"
                                y="19"
                                width="56"
                                height="70"
                                rx="8"
                                fill={front && count > 1 ? "currentColor" : "#0b0b0d"}
                                stroke="currentColor"
                                strokeOpacity={front ? 0.85 : 0.22 + i * 0.09}
                            />
                            <g
                                stroke={front && count > 1 ? "black" : "currentColor"}
                                strokeLinecap="round"
                                strokeWidth="2"
                            >
                                <path d="M56 34h17M56 59h32M56 66h23M56 73h12" opacity=".55" />
                                <path d="M80 34l3 3 6-7" />
                            </g>
                        </g>
                    </motion.g>
                );
            })}
        </svg>
    );
}
