import { useConsentStore } from "@/store/consent";

// Only a fixed event name is sent. No profile, tutor id, URL, exercise text or typed input.
export type LandingEvent =
    | "demo_viewed"
    | "demo_interacted"
    | "tutor_selected"
    | "mode_selected"
    | "exercise_attempted"
    | "exercise_solved"
    | "registration_opened"
    | "registration_completed"
    | "first_lesson_started";

export function trackLanding(event: LandingEvent): void {
    if (!import.meta.env.PROD || !useConsentStore.getState().analytics) return;
    void import("@vercel/analytics")
        .then(({ track }) => {
            if (useConsentStore.getState().analytics) track(event);
        })
        .catch(() => undefined);
}
