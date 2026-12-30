import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
interface StepNavProps {
    onBack?: () => void;
    onNext: () => void;
    nextLabel: string;
    disabled?: boolean;
    className?: string;
}
export function StepNav({ onBack, onNext, nextLabel, disabled, className }: StepNavProps) {
    const { t } = useTranslation("onboarding");
    return (
        <nav className={cn("setup-nav", className)} aria-label={t("shell.navigation")}>
            {onBack ? (
                <button type="button" className="setup-secondary" onClick={onBack}>
                    <ArrowLeft size={17} aria-hidden="true" />
                    {t("shell.back")}
                </button>
            ) : (
                <span />
            )}
            <button type="button" className="setup-primary" onClick={onNext} disabled={disabled}>
                {nextLabel}
                <ArrowRight size={17} aria-hidden="true" />
            </button>
        </nav>
    );
}
