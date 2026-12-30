import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getResult } from "@/api/placement";

export function ListeningPromptCard() {
    const { t } = useTranslation("dashboard");
    if (getResult()?.listening) return null;
    return (
        <section className="study-note">
            <div>
                <h2>{t("overview.listening.title")}</h2>
                <p>{t("overview.listening.description")}</p>
            </div>
            <Link to="/listening">
                {t("overview.listening.action")}
                <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
        </section>
    );
}
