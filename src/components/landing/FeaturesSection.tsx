import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { primaryTutorIds, type PrimaryTutorId } from "../../../server/activeTutors";
import { trackLanding } from "@/lib/landingEvents";
import type { LearningMode } from "@/types/onboarding";
import { useAuthStore } from "@/store/auth";
import { useConsentStore } from "@/store/consent";
import { LandingCta } from "./LandingCta";
import { useLessonDestination } from "./useLessonDestination";
import { LessonStagePreview } from "./LessonStagePreview";
import { TutorGallery } from "./preview/TutorGallery";
import { GoalsSection } from "./goals/GoalsSection";
import { PracticeSection } from "./goals/PracticeSection";
import { HowItWorksSection } from "./how-it-works/HowItWorksSection";
import "./landing.css";

function useDemoView() {
    const consent = useConsentStore((s) => s.analytics);
    const sent = useRef(false);
    useEffect(() => {
        const node = document.getElementById("lesson");
        if (!consent || sent.current || !node || typeof IntersectionObserver === "undefined")
            return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting && !sent.current) {
                    sent.current = true;
                    trackLanding("demo_viewed");
                    observer.disconnect();
                }
            },
            { threshold: 0.3 }
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [consent]);
}

function LessonExperience() {
    const { t } = useTranslation("landing");
    const destination = useLessonDestination();
    const [tutor, setTutor] = useState<PrimaryTutorId>();
    const [mode, setMode] = useState<LearningMode>();
    const currentTutor = tutor ?? primaryTutorIds[0];
    const currentMode = mode ?? "speaking";
    useDemoView();

    function action(label: string, suggestedMode?: LearningMode, suggestedTutor?: PrimaryTutorId) {
        return (
            <LandingCta
                destination={destination}
                choice={{ tutor: tutor ?? suggestedTutor, mode: suggestedMode ?? mode }}
                label={label}
            />
        );
    }

    return (
        <div id="features" className="scroll-mt-16">
            <LessonStagePreview
                tutorId={currentTutor}
                cta={action(t("cta.tryLesson"), mode ?? "general", currentTutor)}
                onInteract={() => trackLanding("demo_interacted")}
            />
            <TutorGallery
                tutorId={currentTutor}
                onSelect={(id) => {
                    setTutor(id);
                    trackLanding("tutor_selected");
                }}
            />
            <GoalsSection
                mode={currentMode}
                onModeChange={(id) => {
                    setMode(id);
                    trackLanding("mode_selected");
                }}
                renderCta={(label) => action(label, currentMode)}
            />
            <PracticeSection
                cta={action(t("cta.keepLearning"), mode ?? "grammar")}
                onAttempt={(correct) =>
                    trackLanding(correct ? "exercise_solved" : "exercise_attempted")
                }
            />
            <HowItWorksSection
                tutorId={currentTutor}
                cta={action(t("cta.interview"), "interview")}
            />
        </div>
    );
}

export function FeaturesSection() {
    const owner = useAuthStore((s) => s.user?.id);
    return <LessonExperience key={owner ?? "guest"} />;
}
