// ARCHITECT: оболочка рельсы — плавающий остров для широких экранов: зазор 8px от кромок, радиус 24
// и матовая поверхность из общего CHROME_SURFACE (#0b0b0d). Glass не берём — §3.5 оставляет blur оверлеям,
// chrome может быть матовым. Тело (SidebarBody) переиспользуется в мобильном drawer, поэтому
// разметка пунктов существует в одном месте.
// ARCHITECT: ручка — трапециевидный выступ, вырезанный из той же поверхности: SVG одной заливкой #0b0b0d
// заходит на 1px внутрь кромки и перекрывает её границу, поэтому шва и проходящей линии нет — выступ
// читается частью острова, а не приклеенной кнопкой. Контур рисуется незамкнутым путём: слева штриха нет.
// ARCHITECT: ширина острова и отступ контента едут по одной пружине (SIDEBAR_MOTION): разные кривые
// разъезжали бы кромку панели относительно сайдбара во время анимации.

import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CHROME_RADIUS, CHROME_SURFACE } from "@/lib/chrome";
import { SidebarBody } from "./SidebarBody";
import {
    SIDEBAR_MOTION,
    SIDEBAR_WIDTH_COLLAPSED,
    SIDEBAR_WIDTH_EXPANDED,
    SIDEBAR_WIDTH_VAR,
} from "./sidebarLayout";
import { SIDEBAR_FOCUS_RING } from "./navigation";

/** Пружина выступа: отклик наведения и нажатия — движение самой кнопки, а не оболочки. */
const TAB_MOTION = { type: "spring", stiffness: 420, damping: 30 } as const;

interface SidebarProps {
    isCollapsed: boolean;
    onToggle: () => void;
}

export function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
    const { t } = useTranslation("dashboard");
    // ARCHITECT: при prefers-reduced-motion движение выключается целиком (duration 0): геометрия остаётся
    // верной, но ширина и отступ встают мгновенно.
    const shouldReduceMotion = useReducedMotion();
    const transition = shouldReduceMotion ? { duration: 0 } : { ...SIDEBAR_MOTION };

    // ARCHITECT: полоса сцены позиционируется от ширины острова, а она живёт в соседней ветке дерева (контент),
    // поэтому значение пишется в :root. Пружина ширины здесь ни при чём: переменная отражает выбранное
    // состояние разом, а плавно к нему едет только сам остров.
    useEffect(() => {
        const width = isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED;

        document.documentElement.style.setProperty(SIDEBAR_WIDTH_VAR, `${width}px`);
    }, [isCollapsed]);

    return (
        <motion.aside
            initial={false}
            animate={{
                width: isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED,
            }}
            transition={transition}
            data-testid="app-sidebar-island"
            className={cn(
                "fixed left-2 top-2 bottom-2 z-40 hidden h-auto flex-col md:flex",
                CHROME_SURFACE,
                CHROME_RADIUS.island
            )}
        >
            <div
                className={cn("flex h-full min-h-0 flex-col overflow-hidden", CHROME_RADIUS.island)}
            >
                <SidebarBody isCollapsed={isCollapsed} />
            </div>

            {/* ARCHITECT: горбик-трапеция: выступ выступает на ~11px за кромку и не достаёт до контента —
                зазор задаёт отступ main в AppLayout (SIDEBAR_CONTENT_GAP_PX). Наведение и нажатие — только
                масштаб от левой кромки заливки, без смены цвета: выступ растёт вправо и сайдбар не задевает.
                Position и scale разведены по двум узлам, чтобы трансформы не спорили (§7.3). */}
            <button
                type="button"
                onClick={onToggle}
                aria-label={isCollapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
                className={cn(
                    "absolute -right-3 top-1/2 flex h-20 w-8 -translate-y-1/2 items-center justify-end pr-[1px] text-[#f0f0f5]/60",
                    SIDEBAR_FOCUS_RING
                )}
            >
                <motion.span
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ ...TAB_MOTION }}
                    style={{ transformOrigin: "19px center" }}
                    className="relative flex h-full w-full items-center justify-end pr-[1px]"
                >
                    <svg
                        viewBox="0 0 32 80"
                        className="absolute inset-0 h-full w-full fill-[#0b0b0d] stroke-white/5"
                        aria-hidden="true"
                    >
                        <path
                            d="M 19 6 L 27 14 Q 32 19 32 27 L 32 53 Q 32 61 27 66 L 19 74"
                            strokeWidth="1"
                            strokeLinejoin="round"
                        />
                    </svg>
                    {isCollapsed ? (
                        <ChevronRight
                            className="relative size-4"
                            strokeWidth={1.5}
                            aria-hidden="true"
                        />
                    ) : (
                        <ChevronLeft
                            className="relative size-4"
                            strokeWidth={1.5}
                            aria-hidden="true"
                        />
                    )}
                </motion.span>
            </button>
        </motion.aside>
    );
}
