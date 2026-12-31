import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { EnglishLevel, OnboardingData, OnboardingStep } from "@/types/onboarding";
import { useStartSession } from "@/hooks/useStartSession";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/store/toast";
import { resolveOnboardingStep } from "@/lib/onboarding";
import { Seo } from "@/components/shared/Seo";
import { OnboardingShell } from "@/components/onboarding/OnboardingShell";
import { OnboardingStepView } from "@/components/onboarding/OnboardingStepView";
import {
    clearOnboardingDraft,
    emptyOnboardingData,
    onboardingDraftKey,
    readOnboardingDraft,
    saveOnboardingDraft,
} from "@/components/onboarding/onboardingDraft";
import { primaryTutorIds } from "../../server/activeTutors";
import { landingChoice, withLessonChoice } from "@/lib/landingIntent";
import { trackLanding } from "@/lib/landingEvents";

export type OnboardingFlow = "full" | "session";
interface OnboardingProps {
    flow?: OnboardingFlow;
}
const STEP_ORDERS: Record<OnboardingFlow, OnboardingStep[]> = {
    full: ["intro", "assessment", "goals", "schedule", "lesson"],
    session: ["blobatar-selection", "mode-selection"],
};

export function Onboarding({ flow = "full" }: OnboardingProps) {
    const { t } = useTranslation("onboarding");
    const { t: tCommon } = useTranslation("common");
    const navigate = useNavigate();
    const { startSession } = useStartSession();
    const [searchParams, setSearchParams] = useSearchParams();
    const owner = useAuthStore((state) => state.user?.id ?? "anonymous");
    const key = onboardingDraftKey(flow, owner);
    const stepOrder = STEP_ORDERS[flow];
    const fromLanding = searchParams.get("from") === "landing";
    const needsSetup = useAuthStore((s) => s.user?.onboardingCompleted === false);
    const choice = landingChoice(searchParams);
    const selected =
        flow === "session" && !fromLanding
            ? primaryTutorIds.find((id) => id === searchParams.get("tutor"))
            : undefined;
    const [initial] = useState(() => readOnboardingDraft(key, stepOrder));
    const startStep =
        flow === "session" && choice.tutor
            ? "mode-selection"
            : flow === "full" && fromLanding && needsSetup
              ? "assessment"
              : stepOrder[0];
    const currentStep = resolveOnboardingStep(
        stepOrder,
        searchParams.get("step"),
        selected ? "mode-selection" : (initial?.step ?? startStep)
    );
    const setCurrentStep = useCallback(
        (step: OnboardingStep) => {
            // ARCHITECT: the route owns the current step so entry links, back navigation and reload agree.
            setSearchParams(
                (previous) => {
                    const next = new URLSearchParams(previous);
                    next.set("step", step);
                    return next;
                },
                { replace: true }
            );
        },
        [setSearchParams]
    );
    const [data, setData] = useState<OnboardingData>(() => {
        const saved = initial?.data ?? emptyOnboardingData();
        if (selected) return { ...saved, blobatarId: selected };
        if (flow === "session") return withLessonChoice(saved, choice);
        if (owner !== "anonymous" || !fromLanding) return saved;
        // A guest can return to the landing page and change the initial suggestion.
        // Never replace an account's choices or progress made inside the wizard.
        if (initial?.step === "intro")
            return {
                ...saved,
                blobatarId: choice.tutor ?? saved.blobatarId,
                learningMode: choice.mode ?? saved.learningMode,
            };
        return withLessonChoice(saved, choice);
    });
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const inFlight = useRef(false);
    const currentStepIndex = stepOrder.indexOf(currentStep);
    const stepNumber = currentStepIndex + 1;
    const totalSteps = stepOrder.length;
    const activeKey = useRef(key);

    useEffect(() => {
        document.getElementById("main")?.focus({ preventScroll: true });
    }, [currentStep]);

    useEffect(() => {
        // ARCHITECT: registration moves the anonymous choices to the new account; other account switches never share a draft.
        const changed = activeKey.current !== key;
        const restored = changed ? readOnboardingDraft(key, stepOrder) : null;
        if (changed && (restored || !activeKey.current.endsWith(":anonymous"))) {
            if (activeKey.current.endsWith(":anonymous")) clearOnboardingDraft(activeKey.current);
            activeKey.current = key;
            setData(restored?.data ?? emptyOnboardingData());
            setCurrentStep(restored?.step ?? stepOrder[0]);
            return;
        }
        if (activeKey.current !== key) clearOnboardingDraft(activeKey.current);
        activeKey.current = key;
        saveOnboardingDraft(key, { step: currentStep, data });
    }, [key, currentStep, data, stepOrder, setCurrentStep]);

    const updateData = (updates: Partial<OnboardingData>) => {
        setData((previous) => ({ ...previous, ...updates }));
        const tutor = updates.blobatarId;
        if (flow === "session" && tutor) {
            setSearchParams(
                (previous) => {
                    const next = new URLSearchParams(previous);
                    next.set("tutor", tutor);
                    return next;
                },
                { replace: true }
            );
        }
    };
    const finish = async () => {
        if (inFlight.current || !data.blobatarId || !data.learningMode) return;
        inFlight.current = true;
        setBusy(true);
        setFailed(false);
        try {
            if (flow === "full") {
                await useAuthStore.getState().completeOnboarding();
                if (useAuthStore.getState().user?.emailVerified === false) {
                    clearOnboardingDraft(key);
                    navigate("/verify-email?sent=1", { replace: true });
                    return;
                }
            }
            const started = await startSession(data.blobatarId, data.learningMode, {
                stayOnError: true,
            });
            if (started) {
                if (flow === "full" && needsSetup) trackLanding("first_lesson_started");
                clearOnboardingDraft(key);
            } else setFailed(true);
        } catch {
            setFailed(true);
            toast.error(t("shell.startError"));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };
    const handleNext = () => {
        if (busy) return;
        if (currentStepIndex + 1 < totalSteps) {
            setData((previous) => ({
                ...previous,
                completedSteps: [...new Set([...previous.completedSteps, stepNumber])],
            }));
            setCurrentStep(stepOrder[currentStepIndex + 1]);
        } else void finish();
    };
    const handleBack = () => {
        if (busy) return;
        setFailed(false);
        if (currentStepIndex > 0) setCurrentStep(stepOrder[currentStepIndex - 1]);
        else if (flow === "session") navigate("/app/sessions");
    };
    const handleTestComplete = (level: EnglishLevel) => {
        updateData({ englishLevel: level });
        handleNext();
    };

    return (
        <OnboardingShell progress={(stepNumber / totalSteps) * 100} tutorId={data.blobatarId}>
            <Seo
                indexable={false}
                title={
                    flow === "session"
                        ? tCommon("onboarding.seoNewSession")
                        : tCommon("onboarding.seoSetup")
                }
            />
            <div className={currentStep === "intro" ? "w-full" : "setup-content"} key={currentStep}>
                <fieldset disabled={busy} aria-busy={busy} className="min-w-0 border-0 p-0 m-0">
                    <OnboardingStepView
                        step={currentStep}
                        data={data}
                        stepNumber={stepNumber}
                        totalSteps={totalSteps}
                        onNext={handleNext}
                        onBack={handleBack}
                        onUpdate={updateData}
                        onTestComplete={handleTestComplete}
                    />
                </fieldset>
                {busy && (
                    <p role="status" className="mt-4 text-center text-sm">
                        {t("shell.starting")}
                    </p>
                )}
                {failed && (
                    <p role="alert" className="setup-error">
                        {t("shell.startError")}
                    </p>
                )}
            </div>
        </OnboardingShell>
    );
}
