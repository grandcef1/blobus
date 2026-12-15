import { motion, useInView, useReducedMotion } from "framer-motion";
import { useRef } from "react";

import { dialogueStrands } from "./dialogueStrands";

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
            {dialogueStrands.map(({ frames, opacity }, index) => (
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
