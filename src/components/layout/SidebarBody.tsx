import { Link } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BrandBlobatar } from "@/components/landing/BrandBlobatar";
import { SidebarNav } from "./SidebarNav";
import { SidebarRecentSessions } from "./SidebarRecentSessions";
import { SidebarProfileCard } from "./SidebarProfileCard";

interface SidebarBodyProps {
    isCollapsed: boolean;
    onToggle?: () => void;
}

export function SidebarBody({ isCollapsed, onToggle }: SidebarBodyProps) {
    const { t } = useTranslation("dashboard");
    const Toggle = isCollapsed ? PanelLeftOpen : PanelLeftClose;
    const label = isCollapsed ? t("nav.expandMenu") : t("nav.collapseMenu");

    return (
        <div className="scene-nav" data-compact={isCollapsed}>
            <div className="scene-nav-brand">
                <Link to="/" title={t("nav.goHome")} aria-label={t("nav.goHome")}>
                    <BrandBlobatar interactive={false} className="size-9" />
                    {!isCollapsed && t("nav.brand")}
                </Link>
                {onToggle && (
                    <button
                        type="button"
                        onClick={onToggle}
                        aria-expanded={!isCollapsed}
                        aria-label={label}
                        title={label}
                    >
                        <Toggle size={19} aria-hidden />
                    </button>
                )}
            </div>
            <div className="scene-nav-actions">
                <Link
                    to="/session/new"
                    className="scene-nav-new"
                    aria-label={t("nav.newSession")}
                    title={isCollapsed ? t("nav.newSession") : undefined}
                >
                    <Plus size={19} aria-hidden />
                    {!isCollapsed && <span>{t("nav.newSession")}</span>}
                </Link>
            </div>
            <nav aria-label={t("nav.mainNav")}>
                <SidebarNav isCollapsed={isCollapsed} />
                <SidebarRecentSessions isCollapsed={isCollapsed} />
            </nav>
            <SidebarProfileCard isCollapsed={isCollapsed} />
        </div>
    );
}
