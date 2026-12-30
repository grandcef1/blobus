import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ProgressSession } from "@/api/progress";
import { Identity } from "@/live/Identity";
import { useSessionLabel } from "./studySession";

interface Props {
    session: ProgressSession | null;
    tutorId: string;
}

export function ContinueLearningCard({ session, tutorId }: Props) {
    const { t } = useTranslation("dashboard");
    const describe = useSessionLabel();
    const lesson = session ? describe(session) : null;

    return (
        <section className="study-focus">
            <div>
                <h2>{lesson?.title || lesson?.mode || t("overview.continue.new")}</h2>
                <p>
                    {lesson
                        ? [lesson.tutor, lesson.date].filter(Boolean).join(" · ")
                        : t("overview.continue.hint")}
                </p>
                <Link to={session ? `/app/chat/${encodeURIComponent(session.id)}` : "/session/new"}>
                    {session ? t("overview.continue.resume") : t("overview.continue.start")}
                    <ArrowRight size={19} aria-hidden="true" />
                </Link>
            </div>
            <div aria-hidden="true" className="study-portrait">
                <Identity id={tutorId} state="idle" scripted />
            </div>
        </section>
    );
}
