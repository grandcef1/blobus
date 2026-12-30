import { useTranslation } from "react-i18next";
import type { EnhancedChatSession } from "@/types/session";
import { SessionSummaryCard } from "./SessionSummaryCard";

export function SessionCard({ session }: { session: EnhancedChatSession }) {
    const { t } = useTranslation("dashboard");
    const { completedLessons, totalLessons } = session.progress;
    const complete = totalLessons > 0 && completedLessons >= totalLessons;
    return (
        <SessionSummaryCard
            summary={{
                id: session.id,
                title: session.title,
                mode: session.learningMode,
                tutorId: session.repetitorId,
                createdAt: new Date(session.createdAt).toISOString(),
                updatedAt: new Date(session.lastActivityAt).toISOString(),
            }}
        >
            {totalLessons > 0 && (
                <p>
                    {complete ? t("sessions.card.completed") : t("sessions.card.inProgress")} ·{" "}
                    {t("sessions.card.lessonsProgress", {
                        completed: completedLessons,
                        total: totalLessons,
                    })}
                </p>
            )}
        </SessionSummaryCard>
    );
}
