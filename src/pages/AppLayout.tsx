import "@/appScene.css";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import {
    SIDEBAR_MOTION,
    SIDEBAR_WIDTH_COLLAPSED,
    SIDEBAR_WIDTH_EXPANDED,
} from "@/components/layout/sidebarLayout";
import { SidebarDrawer } from "@/components/layout/SidebarDrawer";
import { MobileTopBar } from "@/components/layout/MobileTopBar";
import { findSectionTitle } from "@/components/layout/navigation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Seo } from "@/components/shared/Seo";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";
const WIDE_MEDIA_QUERY = "(min-width: 1024px)";
const COLLAPSE_STORAGE_KEY = "blobus.sidebar-collapsed";

function readInitialCollapsed(): boolean {
    try {
        const stored = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
        if (stored !== null) return stored === "true";
    } catch {
        return !window.matchMedia(WIDE_MEDIA_QUERY).matches;
    }

    return !window.matchMedia(WIDE_MEDIA_QUERY).matches;
}

export function AppLayout() {
    const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
    const shouldReduceMotion = useReducedMotion();
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(readInitialCollapsed);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [drawerRoute, setDrawerRoute] = useState("");
    const { pathname } = useLocation();

    // ARCHITECT: заголовок вкладки берётся из карты разделов по маршруту: пока его задавали
    // отдельные страницы, название помощи оставалось в шапке и на соседних экранах.
    useDocumentTitle(findSectionTitle(pathname));

    // ARCHITECT: смена маршрута закрывает drawer. Состояние правится на рендере, а не в эффекте:
    // эффект дал бы кадр с открытым меню поверх нового экрана, и это ровно тот случай, для
    // которого React рекомендует сравнивать предыдущее значение на рендере.
    if (drawerRoute !== pathname) {
        setDrawerRoute(pathname);
        if (isDrawerOpen) setIsDrawerOpen(false);
    }

    // ARCHITECT: свёрнутость пишется в localStorage прямо при переключении, а не эффектом на
    // изменение состояния: запись не зависит от того, смонтирован ли layout после смены.
    const handleToggleSidebar = (): void => {
        const nextCollapsed = !isSidebarCollapsed;
        setIsSidebarCollapsed(nextCollapsed);
        try {
            window.localStorage.setItem(COLLAPSE_STORAGE_KEY, String(nextCollapsed));
        } catch {
            // Some private browsing modes only allow in-memory preferences.
        }
    };

    const offsetPx = isSidebarCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED;

    return (
        <div className="app-scene scene-shell flex min-h-dvh" data-section={pathname.split("/")[2]}>
            {/* ARCHITECT: приватные разделы приложения не индексируются; заголовок вкладки остаётся
                за useDocumentTitle выше — имя раздела задаётся картой маршрутов. */}
            <Seo indexable={false} />
            {isDesktop ? (
                <Sidebar isCollapsed={isSidebarCollapsed} onToggle={handleToggleSidebar} />
            ) : (
                <SidebarDrawer open={isDrawerOpen} onOpenChange={setIsDrawerOpen} />
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                {!isDesktop && <MobileTopBar onOpenMenu={() => setIsDrawerOpen(true)} />}

                <motion.main
                    id="main"
                    tabIndex={-1}
                    initial={false}
                    animate={{ marginLeft: isDesktop ? offsetPx : 0 }}
                    transition={shouldReduceMotion ? { duration: 0 } : { ...SIDEBAR_MOTION }}
                    className="scene-main min-w-0 flex-1"
                >
                    {/* ARCHITECT: граница обёрнута вокруг Outlet, а не вокруг каждой страницы: один
                        узел покрывает все дочерние маршруты /app, сайдбар и топбар остаются живыми, а
                        key по pathname сбрасывает ошибку при уходе на другой маршрут. */}
                    <RouteErrorBoundary key={pathname}>
                        <Outlet />
                    </RouteErrorBoundary>
                </motion.main>
            </div>
        </div>
    );
}
