// ARCHITECT: мобильная шапка — точка доступа к меню и профилю там, где рельса скрыта.
// Кнопки не меньше 44px: это тач-цели. Высота h-14 совпадает с ChatHeader, чтобы переход
// между экранами не дёргал композицию.

import { Link } from "react-router-dom";
import { Menu } from "lucide-react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { useProfile } from "@/hooks/useProfile";
import { useAuthStore } from "@/store/auth";
import { cn } from "@/lib/utils";
import { SIDEBAR_FOCUS_RING } from "./navigation";

interface MobileTopBarProps {
    onOpenMenu: () => void;
}

const ICON_BUTTON =
    "flex size-11 shrink-0 items-center justify-center rounded-xl text-[#f0f0f5]/70 transition-colors hover:bg-white/[0.06] hover:text-[#f0f0f5]";

export function MobileTopBar({ onOpenMenu }: MobileTopBarProps) {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const user = useAuthStore((state) => state.user);
    // ARCHITECT: тот же источник имени и аватара, что у рельсы: профиль, а не мок-блобатар.
    const { profile } = useProfile({ silent: true });
    const displayName = profile?.displayName || user?.name || tCommon("profile.fallbackName");

    return (
        <header
            data-testid="app-mobile-topbar"
            className="scene-mobile sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 px-2 md:hidden"
        >
            <button
                type="button"
                data-open-navigation
                aria-haspopup="dialog"
                onClick={onOpenMenu}
                aria-label={tCommon("a11y.openMenu")}
                className={cn(ICON_BUTTON, SIDEBAR_FOCUS_RING)}
            >
                <Menu className="size-5" aria-hidden="true" />
            </button>

            <Link
                to="/app/overview"
                className="mx-auto flex min-h-11 items-center px-4 text-lg font-semibold tracking-tight"
            >
                Blobus
            </Link>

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
