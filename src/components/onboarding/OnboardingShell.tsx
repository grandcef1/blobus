import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { preview, primaryTutor, type PrimaryTutorId } from "@/live/profiles";
import { useLanguageStore } from "@/store/language";
import type { LanguageCode } from "@/lib/i18n";
import "@/appScene.css";
import "./setup.css";

interface OnboardingShellProps {
    progress?: number;
    showProgress?: boolean;
    tutorId?: string | null;
    children: ReactNode;
}

export function OnboardingShell({
    progress = 0,
    showProgress = true,
    tutorId,
    children,
}: OnboardingShellProps) {
    const { t, i18n } = useTranslation("onboarding");
    const setLanguage = useLanguageStore((state) => state.setLanguage);
    const tutor: PrimaryTutorId = primaryTutor(tutorId ?? "kai");
    return (
        <div
            className="setup-scene"
            data-tutor={tutor}
            style={
                {
                    "--selected-color": preview[tutor][0],
                    "--scene-on-accent":
                        tutor === "oscar" || tutor === "luna" ? "white" : "#141412",
                } as CSSProperties
            }
        >
            <header className="setup-topbar">
                <Link to="/" className="setup-wordmark" aria-label="Blobus">
                    blobus<span aria-hidden="true">.</span>
                </Link>
                <select
                    className="setup-language"
                    value={i18n.resolvedLanguage?.split("-")[0] ?? "ru"}
                    onChange={(event) => setLanguage(event.target.value as LanguageCode)}
                    aria-label={t("shell.language")}
                >
                    <option value="ru">Русский</option>
                    <option value="en">English</option>
                    <option value="es">Español</option>
                </select>
            </header>
            {showProgress && progress > 0 && (
                <div
                    className="setup-progress"
                    role="progressbar"
                    aria-label={t("shell.progress")}
                    aria-valuenow={Math.round(progress)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                >
                    <span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
                </div>
            )}
            <main id="main" tabIndex={-1} className="setup-main">
                {children}
            </main>
        </div>
    );
}
