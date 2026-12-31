import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginGoogleSetup, completeGoogleSetup } from "./googleSetup";
import { landingChoice, lessonLink, withLessonChoice } from "./landingIntent";
import { trackLanding } from "./landingEvents";
import { useConsentStore } from "@/store/consent";
import {
    emptyOnboardingData,
    onboardingDraftKey,
    readOnboardingDraft,
} from "@/components/onboarding/onboardingDraft";

const track = vi.hoisted(() => vi.fn());
vi.mock("@vercel/analytics", () => ({ track }));
const choice = { tutor: "kai", mode: "grammar" } as const;
const draft = (id: string) => readOnboardingDraft(onboardingDraftKey("full", id), ["assessment"]);

beforeEach(() => {
    track.mockReset();
    sessionStorage.clear();
    history.replaceState(null, "", lessonLink("/onboarding", choice));
});

afterEach(() => {
    history.replaceState(null, "", "/");
    useConsentStore.getState().resetDecision();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    sessionStorage.clear();
});

describe("Landing to setup", () => {
    it("carries active options only from explicit landing links", () => {
        expect(landingChoice(new URLSearchParams(location.search))).toEqual(choice);
        expect(landingChoice(new URLSearchParams("mode=grammar&tutor=kai"))).toEqual({});
        expect(
            landingChoice(new URLSearchParams("from=landing&mode=custom&tutor=retired"))
        ).toEqual({});
        expect(lessonLink("/session/new", choice)).toBe(
            "/session/new?from=landing&tutor=kai&mode=grammar"
        );
    });
    it("only fills missing choices, preserving progress and preferences", () => {
        const previous = {
            ...emptyOnboardingData(),
            blobatarId: "luna" as const,
            completedSteps: [1, 2],
        };
        expect(withLessonChoice(previous, choice)).toMatchObject({
            blobatarId: "luna",
            learningMode: "grammar",
            completedSteps: [1, 2],
        });
        expect(previous.learningMode).toBeNull();
    });
    it("restores a new Google registration in this tab once", () => {
        beginGoogleSetup(true);
        const now = new Date().toISOString();
        completeGoogleSetup("new-user", now);
        expect(draft("new-user")?.data).toMatchObject({
            blobatarId: "kai",
            learningMode: "grammar",
        });
        completeGoogleSetup("other", now);
        expect(draft("other")).toBeNull();
    });
    it("never applies a Google preset to an existing account or existing draft", () => {
        beginGoogleSetup(true);
        completeGoogleSetup("existing", "2020-01-01T00:00:00Z");
        expect(draft("existing")).toBeNull();
        const key = onboardingDraftKey("full", "existing");
        sessionStorage.setItem(key, "untouched");
        beginGoogleSetup(true);
        completeGoogleSetup("existing", new Date().toISOString());
        expect(sessionStorage.getItem(key)).toBe("untouched");
    });
    it("respects revoked consent even while loading analytics", async () => {
        vi.stubEnv("PROD", true);
        trackLanding("demo_viewed");
        useConsentStore.getState().acceptAll();
        trackLanding("mode_selected");
        useConsentStore.getState().acceptNecessary();
        await vi.dynamicImportSettled();
        expect(track).not.toHaveBeenCalled();
        useConsentStore.getState().acceptAll();
        trackLanding("first_lesson_started");
        await vi.dynamicImportSettled();
        expect(track.mock.calls).toEqual([["first_lesson_started"]]);
    });
});
