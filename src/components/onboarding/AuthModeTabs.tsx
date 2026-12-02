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
        <div className="flex w-full" role="tablist" aria-label={t("auth.tabsLabel")}>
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
                            "flex min-h-11 flex-1 items-center justify-center text-sm font-medium transition-colors",
                            isActive
                                ? "text-[#f0f0f5]"
                                : "text-[#f0f0f5]/50 hover:text-[#f0f0f5]/80",
                            FOCUS_RING
                        )}
                    >
                        <span
                            className={cn(
                                "relative",
                                isActive &&
                                    "after:absolute after:inset-x-0 after:-bottom-1 after:h-px after:bg-[#f0f0f5] after:content-['']"
                            )}
                        >
                            {t(tab.labelKey)}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
