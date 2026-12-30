import { useTranslation } from "react-i18next";
import type { ProgressSession } from "@/api/progress";
import { getModeLabelKey, tutorDisplayName } from "@/lib/sessionTitle";

export function useSessionLabel() {
    const { t, i18n } = useTranslation("dashboard");
    const format = new Intl.DateTimeFormat(i18n.language, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
    return (session: ProgressSession) => {
        const tutor =
            tutorDisplayName(session.tutorId, i18n.language) ?? t("sessions.card.tutorFallback");
        const modeKey = getModeLabelKey(session.mode);
        const mode = modeKey ? t(modeKey) : session.mode;
        const date = Number.isFinite(Date.parse(session.updatedAt))
            ? format.format(new Date(session.updatedAt))
            : null;
        const title = session.topic?.trim() || session.title?.trim();
        return { tutor, mode, title, date, label: mode ? `${tutor} · ${mode}` : tutor };
    };
}
