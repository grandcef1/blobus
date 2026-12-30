import { ArrowUpRight, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ProgressSession } from "@/api/progress";
import { useSessionLabel } from "./studySession";

export function RecentLessonsSection({ sessions }: { sessions: readonly ProgressSession[] }) {
    const { t } = useTranslation("dashboard");
    const describe = useSessionLabel();
    return (
        <section className="study-recent" aria-labelledby="recent-lessons-title">
            <header>
                <h2 id="recent-lessons-title">{t("overview.recent.title")}</h2>
                <Link to="/app/sessions">
                    {t("overview.recent.viewAll")}
                    <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
            </header>
            {sessions.length === 0 ? (
                <p>{t("overview.recent.empty")}</p>
            ) : (
                <ul>
                    {sessions.map((session) => {
                        const { date, title, label } = describe(session);
                        return (
                            <li key={session.id}>
                                <Link to={`/app/chat/${encodeURIComponent(session.id)}`}>
                                    <strong>{title || label}</strong>
                                    <span>{title && label}</span>
                                    <time dateTime={session.updatedAt}>{date}</time>
                                    <span>
                                        {session.status && t(`overview.recent.${session.status}`)}
                                    </span>
                                    <ChevronRight size={17} aria-hidden="true" />
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
