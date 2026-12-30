import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { SidebarBody } from "./SidebarBody";
import {
    SIDEBAR_MOTION,
    SIDEBAR_WIDTH_COLLAPSED,
    SIDEBAR_WIDTH_EXPANDED,
    SIDEBAR_WIDTH_VAR,
} from "./sidebarLayout";

interface SidebarProps {
    isCollapsed: boolean;
    onToggle: () => void;
}

export function Sidebar({ isCollapsed, onToggle }: SidebarProps) {
    const reduce = useReducedMotion();
    const width = isCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED;

    useEffect(() => {
        const root = document.documentElement;
        root.style.setProperty(SIDEBAR_WIDTH_VAR, width + "px");
        return () => {
            root.style.removeProperty(SIDEBAR_WIDTH_VAR);
        };
    }, [width]);

    return (
        <motion.aside
            initial={false}
            animate={{ width }}
            transition={reduce ? { duration: 0 } : { ...SIDEBAR_MOTION }}
            data-testid="app-sidebar-island"
            className="scene-rail fixed inset-y-0 left-0 z-40 hidden md:block"
        >
            <SidebarBody isCollapsed={isCollapsed} onToggle={onToggle} />
        </motion.aside>
    );
}
