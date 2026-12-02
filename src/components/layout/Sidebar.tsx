// ARCHITECT: оболочка рельсы — плавающий остров для широких экранов: зазор 8px от кромок, радиус 24
// и матовая поверхность (border-white/5 + #0d0d0d). Glass не берём — §3.5 оставляет blur оверлеям,
// chrome может быть матовым. Тело (SidebarBody) переиспользуется в мобильном drawer, поэтому
// разметка пунктов существует в одном месте.
// ARCHITECT: клип по радиусу живёт на обёртке тела, а не на острове: ручка-горбик обязана выступать
// на 12px за кромку и читаться его частью. Поэтому у острова overflow visible, у тела — hidden.

import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CHROME_PANEL_RADIUS } from "@/components/shared/chromeSurface";
import { SidebarBody } from "./SidebarBody";
import { SIDEBAR_FOCUS_RING } from "./navigation";

export const SIDEBAR_WIDTH_EXPANDED = 300;
export const SIDEBAR_WIDTH_COLLAPSED = 72;

interface SidebarProps {
    isCollapsed: boolean;
    onToggle: () => void;
}

export function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
    const { t } = useTranslation("dashboard");
    // ARCHITECT: при prefers-reduced-motion ширина встаёт мгновенно (duration 0): движение выключено,
    // но геометрия остаётся верной.
    const shouldReduceMotion = useReducedMotion();

    return (
        <motion.aside
            initial={false}
            animate={{
                width: isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED,
            }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: "easeInOut" }}
            className={cn(
                "fixed left-2 top-2 bottom-2 z-40 hidden h-auto flex-col border border-white/5 bg-[#0d0d0d] md:flex",
                CHROME_PANEL_RADIUS
            )}
        >
            <div
                className={cn("flex h-full min-h-0 flex-col overflow-hidden", CHROME_PANEL_RADIUS)}
            >
                <SidebarBody isCollapsed={isCollapsed} />
            </div>

            {/* ARCHITECT: горбик вместо круглой кнопки: половинка скругления справа продолжает кромку
                острова, border-l-0 убирает шов. -right-3 (12px) не достаёт до контента — зазор задаёт
                отступ main в AppLayout. */}
            <button
                type="button"
                onClick={onToggle}
                aria-label={isCollapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
                className={cn(
                    "absolute -right-3 top-1/2 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-full border border-l-0 border-white/5 bg-[#0d0d0d] text-[#f0f0f5]/60 transition-colors hover:border-white/15 hover:text-[#f0f0f5]",
                    SIDEBAR_FOCUS_RING
                )}
            >
                {isCollapsed ? (
                    <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                    <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
                )}
            </button>
        </motion.aside>
    );
}
