// ARCHITECT: мобильная шапка — точка доступа к меню и профилю там, где рельса скрыта.
// Заголовок раздела берётся из общего списка навигации, поэтому шапка и меню не расходятся.
// Кнопки не меньше 44px: это тач-цели. Высота h-14 совпадает с ChatHeader, чтобы переход
// между экранами не дёргал композицию.

import { Link, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useProfile } from "@/hooks/useProfile";
import { useAuthStore } from "@/store/auth";
import { cn } from "@/lib/utils";
import { CHROME_RADIUS, CHROME_SURFACE } from "@/lib/chrome";
import { SIDEBAR_FOCUS_RING, findSectionTitle } from "./navigation";

interface MobileTopBarProps {
    onOpenMenu: () => void;
}

const ICON_BUTTON =
    "flex size-11 shrink-0 items-center justify-center rounded-xl text-[#f0f0f5]/70 transition-colors hover:bg-white/[0.06] hover:text-[#f0f0f5]";

export function MobileTopBar({ onOpenMenu }: MobileTopBarProps) {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { pathname } = useLocation();
    const user = useAuthStore((state) => state.user);
    // ARCHITECT: тот же источник имени и аватара, что у рельсы: профиль, а не мок-блобатар.
    const { profile } = useProfile({ silent: true });
    const displayName = profile?.displayName || user?.name || tCommon("profile.fallbackName");

    return (
        <header
            data-testid="app-mobile-topbar"
            className={cn(
                "sticky top-2 z-30 mx-2 mb-2 flex h-14 shrink-0 items-center gap-2 px-2 md:hidden",
                CHROME_SURFACE,
                CHROME_RADIUS.strip
            )}
        >
            <button
                type="button"
                onClick={onOpenMenu}
                aria-label={tCommon("a11y.openMenu")}
                className={cn(ICON_BUTTON, SIDEBAR_FOCUS_RING)}
            >
                <Menu className="size-5" aria-hidden="true" />
            </button>

            <p className="min-w-0 flex-1 truncate text-center text-sm font-medium text-[#f0f0f5]">
                {findSectionTitle(pathname)}
            </p>

            <Link
                to="/app/profile"
                aria-label={t("nav.profile")}
                className={cn(ICON_BUTTON, SIDEBAR_FOCUS_RING)}
            >
                <UserAvatar
                    avatarUrl={profile?.avatarUrl ?? null}
                    providerAvatarUrl={profile?.providerAvatarUrl ?? null}
                    displayName={displayName}
                    className="size-8 bg-white/5"
                />
            </Link>
        </header>
    );
}
