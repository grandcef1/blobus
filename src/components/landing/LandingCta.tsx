import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { lessonLink, type LessonChoice } from "@/lib/landingIntent";
import type { useLessonDestination } from "./useLessonDestination";

interface Props {
    destination: ReturnType<typeof useLessonDestination>;
    choice: LessonChoice;
    label: string;
}

export function LandingCta({ destination, choice, label }: Props) {
    const { t } = useTranslation("landing");
    if (destination.kind === "pending") return <span className="landing-next" aria-busy="true" />;
    const guest = destination.kind === "guest";
    const path = guest
        ? lessonLink("/onboarding", choice)
        : destination.kind === "new"
          ? lessonLink("/session/new", choice)
          : destination.path;
    return (
        <Link to={path} className="landing-next">
            {guest || destination.kind === "new" ? label : t(`cta.${destination.kind}`)}
            <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
    );
}
