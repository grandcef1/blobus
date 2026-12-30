import { useTranslation } from "react-i18next";
import type { StudySummary } from "@/api/progress";

export function MetricsRow({ study }: { study: StudySummary }) {
    const { t, i18n } = useTranslation("dashboard");
    const numbers = new Intl.NumberFormat(i18n.language);
    return (
        <section className="study-totals" aria-labelledby="study-lifetime">
            <h2 id="study-lifetime">{t("overview.metrics.period")}</h2>
            <dl>
                <div className="study-completed">
                    <dt>{t("overview.metrics.completed")}</dt>
                    <dd>{numbers.format(study.completed)}</dd>
                </div>
                <div>
                    <dt>{t("overview.metrics.days")}</dt>
                    <dd>{numbers.format(study.activeDays)}</dd>
                </div>
                <div>
                    <dt>{t("overview.metrics.messages")}</dt>
                    <dd>{numbers.format(study.messages)}</dd>
                </div>
            </dl>
        </section>
    );
}
