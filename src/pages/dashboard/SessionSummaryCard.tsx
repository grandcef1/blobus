import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SessionRowMenu } from "@/components/chat/header/SessionRowMenu";
import type { SessionActions } from "@/components/chat/header/sessionActions";
import { BlobatarAvatar } from "@/components/shared/BlobatarAvatar";
import { getSessionTitle } from "@/lib/sessionTitle";
import type { SessionSummaryDto } from "@/api/sessions";

interface SessionSummaryCardProps {
    readonly summary: SessionSummaryDto;
    readonly actions?: SessionActions;
    readonly children?: ReactNode;
}

export function SessionSummaryCard({ summary, actions, children }: SessionSummaryCardProps) {
    const { t, i18n } = useTranslation("dashboard");
    const title = getSessionTitle(summary, t, i18n.language);
    const details = getSessionTitle({ ...summary, title: null }, t, i18n.language);
    // The list is ordered by creation. Editing a title does not mark a lesson as practised.
    const created = new Date(summary.createdAt);
    const hasDate = Number.isFinite(created.getTime());

    return (
        <article className="history-row">
            <Link to={`/app/chat/${encodeURIComponent(summary.id)}`}>
                <BlobatarAvatar id={summary.tutorId} className="history-avatar" animated={false} />
                <div className="history-label">
                    <h2>{title}</h2>
                    {title !== details && <p>{details}</p>}
                    {children}
                </div>
                {hasDate && (
                    <time dateTime={summary.createdAt}>
                        {created.toLocaleString(i18n.language, {
                            dateStyle: "medium",
                            timeStyle: "short",
                        })}
                    </time>
                )}
            </Link>
            {actions && (
                <SessionRowMenu
                    title={summary.title ?? null}
                    tutorId={summary.tutorId}
                    actions={actions}
                />
            )}
        </article>
    );
}
