import { z } from "zod";
import { primaryTutorIds } from "@/live/profiles";
import type { OnboardingData, OnboardingStep } from "@/types/onboarding";

const dataSchema = z.object({
    blobatarId: z.enum(primaryTutorIds).nullable(),
    learningMode: z.enum(["interview", "speaking", "grammar", "general"]).nullable(),
    englishLevel: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).nullable(),
    schedule: z
        .object({
            frequency: z.enum(["daily", "every-other-day", "3-times-week", "weekly"]),
            durationMinutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]),
            preferredTimeSlots: z.array(z.string().max(40)).max(12),
        })
        .nullable(),
    completedSteps: z.array(z.number().int().min(0).max(5)).max(5),
});
const draftSchema = z.object({ version: z.literal(1), step: z.string().max(30), data: dataSchema });
export interface OnboardingDraft {
    step: OnboardingStep;
    data: OnboardingData;
}
export const emptyOnboardingData = (): OnboardingData => ({
    blobatarId: null,
    learningMode: null,
    englishLevel: null,
    schedule: null,
    completedSteps: [],
});
export const onboardingDraftKey = (flow: string, owner: string) =>
    `blobus-setup-v1:${flow}:${owner}`;

// ARCHITECT: only allowlisted choices are saved in this tab. Auth form values never enter this object.
export function readOnboardingDraft(
    key: string,
    order: readonly OnboardingStep[]
): OnboardingDraft | null {
    try {
        const raw = sessionStorage.getItem(key);
        if (!raw || raw.length > 4096) return null;
        const parsed = draftSchema.safeParse(JSON.parse(raw));
        if (!parsed.success) return null;
        const step = order.find((item) => item === parsed.data.step);
        return step ? { step, data: parsed.data.data } : null;
    } catch {
        return null;
    }
}
export function saveOnboardingDraft(key: string, draft: OnboardingDraft): void {
    try {
        const safe = draftSchema.parse({ version: 1, ...draft });
        sessionStorage.setItem(key, JSON.stringify(safe));
    } catch {
        /* ARCHITECT: unavailable storage must not block setup. */
    }
}
export function clearOnboardingDraft(key: string): void {
    try {
        sessionStorage.removeItem(key);
    } catch {
        /* ARCHITECT: storage is optional. */
    }
}
