// ARCHITECT: табы вход/регистрация — вынесены из AuthStep,
// чтобы компонент не превысил лимит 150 строк после добавления Google-входа.
// ARCHITECT: поверхность таба — матовая (onboardingSurface, без blur), активный таб
// использует общий токен заливки SELECTED_FILL.

import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { SELECTED_FILL } from "@/lib/surfaces";
import { WIZARD_CARD } from "@/components/shared/onboardingSurface";

export type AuthMode = "login" | "register";

interface AuthModeTabsProps {
    mode: AuthMode;
    onChange: (mode: AuthMode) => void;
}

const TABS = [
    { id: "register", labelKey: "auth.tabRegister" },
    { id: "login", labelKey: "auth.tabLogin" },
] as const;

export function AuthModeTabs({ mode, onChange }: AuthModeTabsProps) {
    const { t } = useTranslation("onboarding");

    return (
        <div
            className={cn("mb-6 flex rounded-xl p-1", WIZARD_CARD)}
            role="tablist"
            aria-label={t("auth.tabsLabel")}
        >
            {TABS.map((tab) => (
                <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab.id}
                    onClick={() => onChange(tab.id)}
                    className={cn(
                        "min-h-11 flex-1 rounded-lg text-sm font-medium transition-colors",
                        mode === tab.id
                            ? cn(SELECTED_FILL, "text-[#f0f0f5]")
                            : "text-[#f0f0f5]/50 hover:text-[#f0f0f5]/80"
                    )}
                >
                    {t(tab.labelKey)}
                </button>
            ))}
        </div>
    );
}
