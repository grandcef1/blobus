// ARCHITECT: оживлённый репетитор сцены: кольца Presence позади, блобатар с позой и взглядом из
// tutorVisuals. Позицию и масштаб ведёт внешний слой, дыхание — внутренний: два трансформа на
// одном элементе запрещены (§7.3). Персонаж приходит из каталога пропсом, данные не копируются.

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Blobatar } from "@blobatar/react";
import { useGaze } from "@blobatar/react/gaze";

import type { Blobatar as BlobatarData } from "@/types/blobatar";
import type { PoseOutput } from "@/lib/lesson-stage/pose";
import { BREATHING, DURATIONS, EASE, REACTIONS, WAITING_DOTS } from "@/lib/lesson-stage/tokens";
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

// ARCHITECT: excursion взгляда в единицах viewBox; слежение за указателем не включается — цель задаёт сцена,
// поэтому репетитор смотрит ровно туда, куда велит pose.gaze, и не реагирует на курсор.
const GAZE_TRAVEL = 3;
// ARCHITECT: px на единицу pose.gaze: из центра персонажа строим точку-направление цели (клиентские координаты).
const GAZE_SCALE = 18;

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
    const gazeOn = running && !reducedMotion;
    const oneShot = visuals.oneShot;
    // ARCHITECT: одноразовая реакция — кивок или наклон: отдельный слой, чтобы не смешивать трансформы (§7.3).
    const oneShotAnimate =
        oneShot === "nod"
            ? { y: [0, -REACTIONS.nodPx, 0] }
            : oneShot === "tiltRight"
              ? { rotate: [0, REACTIONS.tiltDeg, 0] }
              : oneShot === "tiltLeft"
                ? { rotate: [0, -REACTIONS.tiltDeg, 0] }
                : { y: 0, rotate: 0 };
    const oneShotTransition = {
        duration: (oneShot === "nod" ? DURATIONS.nod : DURATIONS.tilt) / 1000,
        ease: "easeInOut" as const,
    };

    // ARCHITECT: программный взгляд библиотеки (useGaze + lookAt): драйвер пишет переменные сам, вручную
    // --mo-gz-* не трогаем. Отписка — забота хука: драйвер живёт ровно столько, сколько элемент.
    const svgRef = useRef<SVGSVGElement | null>(null);
    const { ref, lookAt } = useGaze({ travel: GAZE_TRAVEL });
    const attachRef = useCallback(
        (node: SVGSVGElement | HTMLImageElement | null) => {
            ref(node);
            svgRef.current = node instanceof SVGSVGElement ? node : null;
        },
        [ref]
    );

    const aimGaze = useCallback(() => {
        if (!gazeOn) {
            lookAt("rest");
            return;
        }

        const box = svgRef.current?.getBoundingClientRect();

        if (box === undefined || box.width === 0) return;

        lookAt({
            x: box.left + box.width / 2 + pose.gaze.x * GAZE_SCALE,
            y: box.top + box.height / 2 + pose.gaze.y * GAZE_SCALE,
        });
    }, [gazeOn, pose.gaze.x, pose.gaze.y, lookAt]);

    useEffect(() => {
        aimGaze();
        // ARCHITECT: цель взгляда пересчитывается при ресайзе и смене раскладки — драйвер сглаживает сам.
        window.addEventListener("resize", aimGaze);
        return () => window.removeEventListener("resize", aimGaze);
    }, [aimGaze]);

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
                data-testid="reaction-layer"
                className="relative size-full"
                animate={oneShotAnimate}
                transition={reducedMotion ? { duration: 0 } : oneShotTransition}
            >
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
                            ref={attachRef}
                            animate={animate}
                            name={tutor.name}
                            traits={tutor.traits}
                            expression={visuals.expression}
                            className="size-full"
                        />
                    ) : (
                        <Blobatar
                            ref={attachRef}
                            name={tutor.name}
                            traits={tutor.traits}
                            expression={visuals.expression}
                            className="size-full"
                        />
                    )}
                </motion.div>
            </motion.div>

            {/* ARCHITECT: текстовый индикатор ожидания — три монохромные точки с шагом 200 ms; исчезает сразу,
                как только пришла реплика (waiting гаснет вместе с состоянием request). */}
            {visuals.waiting && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1"
                >
                    {Array.from({ length: WAITING_DOTS.count }, (_, index) => (
                        <motion.span
                            key={index}
                            data-testid="waiting-dot"
                            className="block rounded-full bg-[#f0f0f5]"
                            style={{ width: WAITING_DOTS.sizePx, height: WAITING_DOTS.sizePx }}
                            animate={{ opacity: [0, WAITING_DOTS.opacity, 0] }}
                            transition={{
                                duration: (WAITING_DOTS.stepMs * WAITING_DOTS.count) / 1000,
                                repeat: Infinity,
                                ease: "easeInOut",
                                delay: (index * WAITING_DOTS.stepMs) / 1000,
                            }}
                        />
                    ))}
                </div>
            )}
        </motion.div>
    );
}
