import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { WelcomeGlobe } from "./WelcomeGlobe";
interface WelcomeStepProps {
    onNext: () => void;
}
export function WelcomeStep({ onNext }: WelcomeStepProps) {
    const { t } = useTranslation("onboarding");
    return (
        <section className="setup-welcome">
            <div className="setup-welcome-copy">
                <p className="setup-eyebrow">{t("welcome.eyebrow")}</p>
                <h1>{t("welcome.title")}</h1>
                <p className="setup-subtitle">{t("welcome.description")}</p>
                <button type="button" className="setup-primary" onClick={onNext}>
                    {t("welcome.start")}
                    <ArrowRight size={18} aria-hidden="true" />
                </button>
            </div>
            <div className="setup-planet" aria-hidden="true">
                <WelcomeGlobe />
            </div>
        </section>
    );
}
