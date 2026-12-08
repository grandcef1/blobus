// ARCHITECT: волна-контур за персонажем: одна волосяная эхо-копия силуэта репетитора. Блобатар
// рендерится библиотекой с включённой анимацией, а заливка снимается CSS-правилами .presence-echo
// (index.css): контур дышит в покое и в listening, в thinking расходится и гаснет. Только transform и
// opacity — волна не должна читаться как спиннер загрузки (stage-spec §6). Числа живут в tokens.ts и не
// хардкодятся.

import { motion } from "framer-motion";
import { Blobatar } from "@blobatar/react";

import type { Blobatar as BlobatarData } from "@/types/blobatar";
import { WAVE } from "@/lib/lesson-stage/tokens";

export interface PresenceWaveProps {
    readonly mode: "off" | "listening" | "thinking";
    readonly isStatic: boolean;
    readonly tutor: Pick<BlobatarData, "name" | "traits">;
}

export function PresenceWave({ mode, isStatic, tutor }: PresenceWaveProps) {
    // ARCHITECT: контур силуэта берётся тем же рендером библиотеки, заливка снята CSS, поэтому форма
    // волны всегда совпадает с телом. Дыхание несёт присутствие (покой и listening), travel несёт
    // думание (thinking).
    const travel = mode === "thinking" && !isStatic;
    const breathe = !isStatic && !travel;
    const peakOpacity = mode === "listening" ? WAVE.listenOpacityMax : WAVE.restOpacityMax;

    const animate = travel
        ? { scale: [WAVE.travelFrom, WAVE.travelTo], opacity: [WAVE.travelOpacity, 0] }
        : breathe
          ? {
                scale: [WAVE.restScale, WAVE.breathScale, WAVE.restScale],
                opacity: [WAVE.restOpacityMin, peakOpacity, WAVE.restOpacityMin],
            }
          : { scale: WAVE.restScale, opacity: WAVE.restOpacityMin };

    // ARCHITECT: у дыхания scale и opacity идут с разными периодами: на общих кратных фазах парные кадры
    // визуального гейта совпали бы.
    const transition = travel
        ? { duration: WAVE.travelMs / 1000, repeat: Infinity, ease: "easeOut" as const }
        : breathe
          ? {
                scale: {
                    duration: WAVE.breathMs / 1000,
                    repeat: Infinity,
                    ease: "easeInOut" as const,
                },
                opacity: {
                    duration: WAVE.opacityMs / 1000,
                    repeat: Infinity,
                    ease: "easeInOut" as const,
                },
            }
          : { duration: WAVE.fadeMs / 1000, ease: "easeInOut" as const };

    return (
        <motion.div
            aria-hidden="true"
            data-testid="presence-wave"
            className="pointer-events-none absolute inset-0"
            initial={false}
            animate={animate}
            transition={transition}
        >
            <Blobatar
                animate="hover"
                name={tutor.name}
                traits={tutor.traits}
                className="presence-echo size-full"
            />
        </motion.div>
    );
}
