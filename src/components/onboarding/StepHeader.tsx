import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
interface StepHeaderProps {
    eyebrow: string;
    title: string;
    subtitle?: string;
    step?: number;
    totalSteps?: number;
    align?: "center" | "left";
    className?: string;
}
export function StepHeader({
    eyebrow,
    title,
    subtitle,
    step,
    totalSteps,
    className,
}: StepHeaderProps) {
    const { t } = useTranslation("onboarding");
    return (
        <header className={cn("setup-heading", className)}>
            <p className="setup-eyebrow">
                {step !== undefined && totalSteps !== undefined && (
                    <span>
                        {t("shell.step", { step, total: totalSteps })}
                        <span aria-hidden="true"> · </span>
                    </span>
                )}
                {eyebrow}
            </p>
            <h1>{title}</h1>
            {subtitle && <p className="setup-subtitle">{subtitle}</p>}
        </header>
    );
}
