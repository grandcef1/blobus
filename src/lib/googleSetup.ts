import {
    clearOnboardingDraft,
    emptyOnboardingData,
    onboardingDraftKey,
    saveOnboardingDraft,
} from "@/components/onboarding/onboardingDraft";
import { landingChoice, lessonLink, withLessonChoice } from "./landingIntent";
import { trackLanding } from "./landingEvents";

// The redirect discards React state. Only the two public choices and a start time
// cross the redirect in this tab, never form fields, profile information or credentials.
const googleSetupKey = "blobus-setup-google-v1";
const expiry = 15 * 60_000;

export function beginGoogleSetup(register: boolean): void {
    try {
        sessionStorage.removeItem(googleSetupKey);
        if (!register || window.location.pathname !== "/onboarding") return;
        const choice = landingChoice(new URLSearchParams(location.search));
        sessionStorage.setItem(
            googleSetupKey,
            JSON.stringify({
                at: Date.now(),
                selection: lessonLink("/onboarding", choice),
            })
        );
    } catch {
        // Private browsing may disable storage.
    }
}

export function completeGoogleSetup(userId: string, createdAt: string): void {
    try {
        const stored = sessionStorage.getItem(googleSetupKey);
        sessionStorage.removeItem(googleSetupKey);
        if (!stored || stored.length > 512) return;
        const { at, selection } = JSON.parse(stored);
        const created = Date.parse(createdAt);
        if (
            !Number.isFinite(at) ||
            !Number.isFinite(created) ||
            typeof selection !== "string" ||
            at > Date.now() ||
            Date.now() - at > expiry ||
            created < at - 5000 ||
            created > at + expiry
        )
            return;
        trackLanding("registration_completed");
        const key = onboardingDraftKey("full", userId);
        if (sessionStorage.getItem(key) !== null) return;
        const choice = landingChoice(new URL(selection, location.origin).searchParams);
        if (!choice.mode && !choice.tutor) return;
        saveOnboardingDraft(key, {
            step: "assessment",
            data: withLessonChoice(emptyOnboardingData(), choice),
        });
        clearOnboardingDraft(onboardingDraftKey("full", "anonymous"));
    } catch {
        // A missing or malformed optional choice must not affect login.
    }
}
