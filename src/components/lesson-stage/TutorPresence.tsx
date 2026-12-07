// ARCHITECT: оживлённый репетитор сцены: кольца Presence позади, блобатар с позой и взглядом из
// tutorVisuals. Позицию и масштаб ведёт внешний слой, дыхание — внутренний: два трансформа на
// одном элементе запрещены (§7.3). Персонаж приходит из каталога пропсом, данные не копируются.

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Blobatar } from "@blobatar/react";

import type { Blobatar as BlobatarData } from "@/types/blobatar";
import type { PoseOutput } from "@/lib/lesson-stage/pose";
import { BREATHING, DURATIONS, EASE } from "@/lib/lesson-stage/tokens";
import { resolveTutorVisuals } from "@/lib/lesson-stage/tutorVisuals";
import { PresenceRings } from "@/components/lesson-stage/PresenceRings";
import { cn } from "@/lib/utils";

export interface TutorPresenceProps {
    readonly tutor: Pick<BlobatarData, "name" | "traits">;
    readonly pose: PoseOutput;
    readonly reducedMotion: boolean;
    readonly visible: boolean;
    readonly className?: string;
}

export function TutorPresence({
    tutor,
    pose,
    reducedMotion,
    visible,
    className,
}: TutorPresenceProps) {
    // ARCHITECT: typeof-guard нужен для пререндера (scripts/prerender.mjs), где document отсутствует.
    const [tabHidden, setTabHidden] = useState(
        () => typeof document !== "undefined" && document.hidden
    );

    useEffect(() => {
        const onVisibilityChange = () => setTabHidden(document.hidden);
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => document.removeEventListener("visibilitychange", onVisibilityChange);
    }, []);

    const visuals = resolveTutorVisuals({ pose, reducedMotion });
    const animate = visuals.animate;
    const running = visible && !tabHidden;
    const breathing = visuals.breathing && running;
    const ringsStatic = visuals.rings === "static" || !running;

    return (
        <motion.div
            role="img"
            aria-label={tutor.name}
            className={cn("relative", className)}
            animate={{ scale: visuals.scale }}
            transition={
                reducedMotion
                    ? { duration: 0 }
                    : { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift }
            }
        >
            <PresenceRings mode={pose.rings} isStatic={ringsStatic} />
            <motion.div
                className={cn("relative size-full", visuals.gazeClass)}
                animate={breathing ? { scale: [1, 1 + BREATHING.amplitude, 1] } : { scale: 1 }}
                transition={
                    breathing
                        ? {
                              duration: BREATHING.periodMs / 1000,
                              repeat: Infinity,
                              ease: "easeInOut",
                          }
                        : { duration: 0 }
                }
            >
                {animate ? (
                    <Blobatar
                        animate={animate}
                        name={tutor.name}
                        traits={tutor.traits}
                        expression={visuals.expression}
                        className="size-full"
                    />
                ) : (
                    <Blobatar
                        name={tutor.name}
                        traits={tutor.traits}
                        expression={visuals.expression}
                        className="size-full"
                    />
                )}
            </motion.div>
        </motion.div>
    );
}
