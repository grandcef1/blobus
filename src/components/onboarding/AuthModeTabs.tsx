// ARCHITECT: табы вход/регистрация — минималистичный текстовый переключатель без коробочной
// поверхности: активный #f0f0f5 с тонким подчёркиванием 1px, неактивный /50 hover /80. Вынесены
// из AuthForm, чтобы не превышать лимит строк; семантика tablist/tab/aria-selected сохранена.

import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/lib/surfaces";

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
            className="flex w-full items-center justify-between gap-6"
            role="tablist"
            aria-label={t("auth.tabsLabel")}
        >
            {TABS.map((tab) => {
                const isActive = mode === tab.id;

                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onChange(tab.id)}
                        className={cn(
                            "relative min-h-11 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:content-['']",
                            isActive
                                ? "text-[#f0f0f5] after:bg-[#f0f0f5]"
                                : "text-[#f0f0f5]/50 after:bg-transparent hover:text-[#f0f0f5]/80",
                            FOCUS_RING
                        )}
                    >
                        {t(tab.labelKey)}
                    </button>
                );
            })}
        </div>
    );
}
