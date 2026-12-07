// ARCHITECT: скелетон сцены повторяет её форму: круглая заглушка персонажа по центру, две строки реплики под
// ней и три прямоугольника колонки справа, когда карточки ожидаются. Мерцания и градиентов нет — статичные
// матовые поверхности (§7.1); появление по opacity за 200 ms и только если ожидание дольше 300 ms, поэтому
// мгновенная загрузка скелетона не показывает вовсе.

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const APPEAR_DELAY_MS = 300;
const FADE_MS = 200;

/** Появление с задержкой: короткое ожидание не мигает скелетоном. */
function useDelayedAppearance(delayMs: number): boolean {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const timer = window.setTimeout(() => setVisible(true), delayMs);

        return () => window.clearTimeout(timer);
    }, [delayMs]);

    return visible;
}

/** Матовая заглушка блока: поверхность без мерцания, градиента и тени. */
const SURFACE = "rounded-2xl border border-white/5 bg-white/[0.02]";

export interface StageSkeletonProps {
    /** Карточки ожидаются: колонка справа получает три заглушки разной высоты. */
    readonly withCards: boolean;
}

export function StageSkeleton({ withCards }: StageSkeletonProps) {
    const shouldReduceMotion = useReducedMotion();
    const visible = useDelayedAppearance(APPEAR_DELAY_MS);

    if (!visible) return null;

    return (
        <motion.div
            aria-busy="true"
            aria-hidden="true"
            data-testid="stage-skeleton"
            className="flex min-h-0 flex-1 flex-col gap-4 px-3 py-4 md:px-6 lg:gap-6"
            initial={shouldReduceMotion === true ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
                duration: shouldReduceMotion === true ? 0 : FADE_MS / 1000,
                ease: "easeOut",
            }}
        >
            <div className={`h-14 w-full ${SURFACE}`} />

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="flex flex-col items-center justify-center gap-6 lg:col-span-2">
                    <div className="size-40 rounded-full border border-white/5 bg-white/[0.02] md:size-56" />
                    <div className="flex w-full max-w-md flex-col items-center gap-2">
                        <div className="h-3 w-3/4 rounded-full border border-white/5 bg-white/[0.02]" />
                        <div className="h-3 w-1/2 rounded-full border border-white/5 bg-white/[0.02]" />
                    </div>
                </div>

                {withCards && (
                    <div className="flex flex-col gap-4">
                        <div className={`h-28 w-full ${SURFACE}`} />
                        <div className={`h-20 w-full ${SURFACE}`} />
                        <div className={`h-36 w-full ${SURFACE}`} />
                    </div>
                )}
            </div>
        </motion.div>
    );
}
