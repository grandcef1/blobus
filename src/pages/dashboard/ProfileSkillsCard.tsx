import { useTranslation } from "react-i18next";

interface ProfileSkillsCardProps {
    readonly score: number | null;
}

export function ProfileSkillsCard({ score }: ProfileSkillsCardProps) {
    const { t } = useTranslation("dashboard");
    if (score === null) return null;
    return (
        <section className="account-section profile-assessment">
            <h2>{t("profile.assessment")}</h2>
            <p>{t("profile.skills.score", { score })}</p>
        </section>
    );
}
