import { motion, useInView, useReducedMotion } from "framer-motion";
import { useRef } from "react";

// ARCHITECT: одинаковая сетка точек позволяет SVG плавно менять форму волны без покадрового рендера React.
const strands = Array.from({ length: 15 }, (_, index) => {
    const phase = (index - 7) / 7;
    const frames = [0, 1.4, 3.8, 5.1, 0].map((shift) =>
        Array.from({ length: 101 }, (_, i) => {
            const x = i / 100;
            const envelope = Math.sin(Math.PI * x) ** 2;
            const wave =
                Math.sin(x * 12 + phase * 1.65 + shift) * 41 +
                Math.sin(x * 21 - phase * 1.3 - shift) * 19;
            return `${i === 0 ? "M" : "L"}${i * 2.6} ${(90 + wave * envelope).toFixed(2)}`;
        }).join(" ")
    );
    return { frames, opacity: 0.14 + 0.74 * (1 - Math.abs(phase)) ** 2 };
});

export function DialogueSvg() {
    const ref = useRef<SVGSVGElement>(null);
    const active = useInView(ref);
    const reduced = useReducedMotion();
    return (
        <svg
            ref={ref}
            viewBox="0 0 260 180"
            className="size-40 text-[#f0f0f5] md:size-56"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
        >
            <path d="M0 90H260" strokeOpacity=".22" strokeDasharray="1 5" />
            {strands.map(({ frames, opacity }, index) => (
                <motion.path
                    key={index}
                    d={frames[0]}
                    strokeOpacity={opacity}
                    animate={active && !reduced ? { d: frames } : { d: frames[0] }}
                    transition={
                        active && !reduced
                            ? { duration: 6.4, repeat: Infinity, ease: "easeInOut" }
                            : { duration: 0 }
                    }
                />
            ))}
        </svg>
    );
}
