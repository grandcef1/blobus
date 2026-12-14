import { useConsentStore } from "@/store/consent";
import { cn } from "@/lib/utils";
import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { BrandBlobatar } from "./BrandBlobatar";

// ARCHITECT: линии повторяют асимметрию персонажа. Один рисунок масштабируется с ним без растрового фона.
const contours = Array.from({ length: 14 }, (_, index) => index);
const outline =
    "M 0 -162 C 84 -160 181 -59 181 7 C 181 83 86 158 12 158 C -96 158 -180 88 -180 7 C -180 -56 -98 -167 0 -162 Z";

export function HeroBlobatar() {
    // ARCHITECT: до выбора cookies резервируем место под нижнюю панель, сохраняя обе кнопки в первом экране.
    const pending = useConsentStore((state) => state.decidedAt === null);
    const ref = useRef<HTMLDivElement>(null);
    const active = useInView(ref);
    const reduce = useReducedMotion();
    return (
        <div
            ref={ref}
            aria-hidden="true"
            className={cn(
                "relative mx-auto flex w-full items-center justify-center md:aspect-square md:h-auto",
                pending ? "h-[clamp(8rem,100dvh-37rem,29dvh)]" : "h-[clamp(12rem,34dvh,20rem)]"
            )}
        >
            <div className="absolute flex aspect-square h-[125%] max-w-[88vw] items-center justify-center md:h-auto md:w-full lg:w-[110%]">
                <div className="pointer-events-none absolute -inset-1/4 bg-[radial-gradient(closest-side,rgba(230,230,255,0.06),transparent)]" />
                <svg
                    viewBox="-450 -450 900 900"
                    fill="none"
                    className="pointer-events-none absolute h-[180%] w-[180%] text-[#f0f0f5] [mask-image:radial-gradient(ellipse_closest-side,black_45%,transparent_80%)]"
                >
                    <g>
                        {contours.map((i) => (
                            <motion.path
                                key={i}
                                d={outline}
                                stroke="currentColor"
                                vectorEffect="non-scaling-stroke"
                                strokeWidth="0.8"
                                strokeOpacity={0.19 * (1 - i / 14) ** 1.55}
                                transform={`rotate(${i * 3 - 5}) scale(${1.08 + i * 0.07})`}
                                initial={reduce ? false : { opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.6, delay: i * 0.035, ease: "easeOut" }}
                            />
                        ))}
                    </g>
                </svg>
                <motion.div
                    className="relative size-full"
                    animate={active && !reduce ? { scale: [1, 1.016, 1] } : { scale: 1 }}
                    transition={
                        active && !reduce
                            ? { duration: 4, repeat: Infinity, ease: "easeInOut" }
                            : { duration: 0 }
                    }
                >
                    <BrandBlobatar
                        interactive={active && !reduce}
                        className="size-full sm:size-full"
                    />
                </motion.div>
            </div>
        </div>
    );
}
