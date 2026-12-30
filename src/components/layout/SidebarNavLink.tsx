import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { AppNavItem } from "./navigation";

interface SidebarNavLinkProps {
    item: AppNavItem;
    isCollapsed: boolean;
    isActive: boolean;
}

export function SidebarNavLink({ item, isCollapsed, isActive }: SidebarNavLinkProps) {
    const { t } = useTranslation("dashboard");
    const Icon = item.icon;
    const label = t(item.labelKey);
    return (
        <Link
            to={item.href}
            title={isCollapsed ? label : undefined}
            aria-label={isCollapsed ? label : undefined}
            aria-current={isActive ? "page" : undefined}
            className="scene-nav-item"
        >
            <Icon size={19} aria-hidden />
            {!isCollapsed && <span>{label}</span>}
        </Link>
    );
}
