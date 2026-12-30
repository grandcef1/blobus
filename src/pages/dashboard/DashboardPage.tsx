import type { CSSProperties } from "react";
import { primaryTutor, preview } from "@/live/profiles";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { ErrorState } from "@/components/shared/ErrorState";
import { useProgress } from "@/hooks/useProgress";
import { OverviewSkeleton } from "@/components/dashboard/skeletons/OverviewSkeleton";
import { ContinueLearningCard } from "./ContinueLearningCard";
import { ListeningPromptCard } from "./ListeningPromptCard";
import { MetricsRow } from "./MetricsRow";
import { ProgressSection } from "./ProgressSection";
import { RecentLessonsSection } from "./RecentLessonsSection";
import "./overview.css";

export function DashboardPage() {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { progress, isLoading, isError, refetch } = useProgress();

    if (isError)
        return (
            <SectionFrame>
                <div className="mx-auto max-w-6xl">
                    <ErrorState
                        title={tCommon("states.error.title")}
                        description={tCommon("states.error.description")}
                        retryLabel={tCommon("states.error.reload")}
                        onRetry={() => void refetch()}
                    />
                </div>
            </SectionFrame>
        );

    if (isLoading || progress === null) return <OverviewSkeleton />;

    const sessions = Array.isArray(progress.recentSessions) ? progress.recentSessions : [];
    const { study } = progress;
    const review = study?.review;
    const tutorId = primaryTutor(study?.resume?.tutorId ?? sessions[0]?.tutorId);

    return (
        <SectionFrame>
            <div
                className="study-overview"
                data-tutor={tutorId}
                style={{ "--scene-accent": preview[tutorId][0] } as CSSProperties}
            >
                <header className="study-heading">
                    <h1>{t("overview.title")}</h1>
                </header>
                <div className="study-lead">
                    <ContinueLearningCard session={study?.resume ?? null} tutorId={tutorId} />
                    {study && <MetricsRow study={study} />}
                </div>

                <ProgressSection days={study?.days} onRetry={() => void refetch()} />
                <RecentLessonsSection sessions={sessions} />
                {review && (
                    <section className="study-note">
                        <div>
                            <h2>{t("overview.review")}</h2>
                            <p>{review.term}</p>
                        </div>
                        <Link to={`/app/vocabulary?word=${encodeURIComponent(review.id)}`}>
                            {t("overview.openWord")}
                            <ArrowUpRight aria-hidden="true" size={17} />
                        </Link>
                    </section>
                )}
                <ListeningPromptCard />
            </div>
        </SectionFrame>
    );
}
