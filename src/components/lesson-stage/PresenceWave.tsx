// ARCHITECT: единый контур альфа-канала библиотечного силуэта без внутренних швов деталей.
// Transform и opacity сохраняют дыхание и travel из stage-spec §6.

import { useId } from "react";

import { motion } from "framer-motion";
import { Blobatar } from "@blobatar/react";

import type { Blobatar as BlobatarData } from "@/types/blobatar";
import { WAVE } from "@/lib/lesson-stage/tokens";

export interface PresenceWaveProps {
    readonly color?: string;
    readonly mode: "off" | "listening" | "thinking";
    readonly isStatic: boolean;
    readonly tutor: Pick<BlobatarData, "name" | "traits">;
}

export function PresenceWave({ mode, isStatic, tutor, color = "currentColor" }: PresenceWaveProps) {
    const outlineId = useId();
    // ARCHITECT: морфология объединённого альфа-канала исключает внутренние швы деталей: форма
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
            <svg viewBox="0 0 100 100" className="size-full overflow-visible" aria-hidden="true">
                <defs>
                    <filter
                        id={outlineId}
                        x="-20%"
                        y="-20%"
                        width="140%"
                        height="140%"
                        colorInterpolationFilters="sRGB"
                    >
                        <feMorphology
                            in="SourceAlpha"
                            operator="dilate"
                            radius="0.2"
                            result="expanded"
                        />
                        <feComposite
                            in="expanded"
                            in2="SourceAlpha"
                            operator="out"
                            result="outline"
                        />
                        <feFlood floodColor={color} result="color" />
                        <feComposite in="color" in2="outline" operator="in" />
                    </filter>
                </defs>
                <foreignObject width="100" height="100" filter={`url(#${outlineId})`}>
                    <Blobatar
                        animate="hover"
                        name={tutor.name}
                        traits={tutor.traits}
                        className="size-full [&_.mo-eyes]:hidden"
                    />
                </foreignObject>
            </svg>
        </motion.div>
    );
}
