// ARCHITECT: оживлённый репетитор сцены: волна-контур позади, блобатар с позой и взглядом из
// tutorVisuals. Позицию и масштаб ведёт внешний слой, дыхание — внутренний: два трансформа на
// одном элементе запрещены (§7.3). Персонаж приходит из каталога пропсом, данные не копируются.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { palette, traits } from "blobatar";
import { Blobatar } from "@blobatar/react";
import { useGaze } from "@blobatar/react/gaze";

import type { Blobatar as BlobatarData } from "@/types/blobatar";
import type { PoseOutput } from "@/lib/lesson-stage/pose";
import { BREATHING, DURATIONS, EASE, REACTIONS } from "@/lib/lesson-stage/tokens";
import { resolveTutorVisuals } from "@/lib/lesson-stage/tutorVisuals";
import { PresenceWave } from "@/components/lesson-stage/PresenceWave";
import { ThinkingWaves } from "@/components/lesson-stage/ThinkingWaves";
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

// ARCHITECT: прищур — состояние, а не декоративная анимация: сжатие группы глаз по Y с transform-box fill-box,
// чтобы origin считался от самой группы. Библиотека ведёт взгляд переменными --mo-track-*, а в thinking цель
// взгляда {0,0}, поэтому перекрытие transform в этом состоянии не теряет слежение. Числа класса равны токену
// SQUINT: Tailwind видит только литерал, связь держит тест.
const SQUINT_CLASS =
    "[&_.mo-eyes]:[transform:scaleY(0.55)] [&_.mo-eyes]:[transform-box:fill-box] [&_.mo-eyes]:[transform-origin:center]";
// ARCHITECT: морф сжатия нужен только тому, кто движение переносит; в reduced-motion прищур встаёт мгновенно.
// shortcut: нелейерный .mo-eyes { transition: fill } из index.css перебивает слой utilities, поэтому морф
// 200 ms не виден; вернуться (слой, `!` или своё правило), когда сглаживание прищура станет обязательным.
const SQUINT_TRANSITION_CLASS = "[&_.mo-eyes]:transition-transform [&_.mo-eyes]:duration-200";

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
    const bodyColor = useMemo(() => {
        const sample = traits(tutor.name, true, { ...tutor.traits });
        return palette(sample.num("hue", 0, 360), true, sample("tone")).head ?? "currentColor";
    }, [tutor.name, tutor.traits]);
    const running = visible && !tabHidden;
    const breathing = visuals.breathing && running;
    const ringsStatic = visuals.rings === "static" || !running;
    const gazeOn = running && !reducedMotion;
    const oneShot = visuals.oneShot;
    // ARCHITECT: прищур несёт состояние thinking: в покое, речи и реакции глаза остаются открытыми.
    const squint = pose.state === "thinking";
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
            <PresenceWave
                mode={pose.state === "thinking" ? "off" : pose.rings}
                isStatic={ringsStatic}
                color={bodyColor}
                tutor={tutor}
            />
            {pose.state === "thinking" && (
                <ThinkingWaves active={running} reducedMotion={reducedMotion} color={bodyColor} />
            )}
            <motion.div
                data-testid="reaction-layer"
                className="relative size-full"
                animate={oneShotAnimate}
                transition={reducedMotion ? { duration: 0 } : oneShotTransition}
            >
                <motion.div
                    className={cn(
                        "relative size-full",
                        visuals.gazeClass,
                        squint && SQUINT_CLASS,
                        squint && !reducedMotion && SQUINT_TRANSITION_CLASS
                    )}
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
        </motion.div>
    );
}
