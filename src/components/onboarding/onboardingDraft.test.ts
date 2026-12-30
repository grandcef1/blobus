import { beforeEach, describe, expect, it } from "vitest";
import {
    emptyOnboardingData,
    onboardingDraftKey,
    readOnboardingDraft,
    saveOnboardingDraft,
} from "./onboardingDraft";
const order = ["intro", "assessment", "goals", "schedule", "lesson"] as const;
const key = onboardingDraftKey("full", "learner-a");
beforeEach(() => sessionStorage.clear());
describe("onboarding draft", () => {
    it("restores the step and previous choices after a reload", () => {
        const draft = {
            step: "schedule" as const,
            data: {
                ...emptyOnboardingData(),
                blobatarId: "kai" as const,
                learningMode: "interview" as const,
                englishLevel: "B1" as const,
            },
        };
        saveOnboardingDraft(key, draft);
        expect(readOnboardingDraft(key, order)).toEqual(draft);
    });
    it("does not share choices with another account or the new-session flow", () => {
        saveOnboardingDraft(key, { step: "goals", data: emptyOnboardingData() });
        expect(readOnboardingDraft(onboardingDraftKey("full", "learner-b"), order)).toBeNull();
        expect(readOnboardingDraft(onboardingDraftKey("session", "learner-a"), order)).toBeNull();
    });
    it("only serializes the allowlisted non-secret choices", () => {
        const data = {
            ...emptyOnboardingData(),
            password: "synthetic-password",
            token: "synthetic-token",
            email: "learner@example.test",
        };
        saveOnboardingDraft(key, { step: "intro", data });
        const saved = sessionStorage.getItem(key);
        expect(saved).not.toContain("password");
        expect(saved).not.toContain("token");
        expect(saved).not.toContain("email");
    });
    it.each([
        "{broken",
        JSON.stringify({ version: 1, step: "lesson", data: { blobatarId: "unknown" } }),
        JSON.stringify({ version: 2, step: "goals", data: emptyOnboardingData() }),
    ])("ignores invalid or incompatible storage", (value) => {
        sessionStorage.setItem(key, value);
        expect(readOnboardingDraft(key, order)).toBeNull();
    });
    it("does not restore a step from a different flow", () => {
        saveOnboardingDraft(key, { step: "mode-selection", data: emptyOnboardingData() });
        expect(readOnboardingDraft(key, order)).toBeNull();
    });
});
