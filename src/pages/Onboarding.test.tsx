import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation, useNavigate } from "react-router-dom";
import type { ComponentProps, ReactNode } from "react";
import type { OnboardingStepView } from "@/components/onboarding/OnboardingStepView";
import {
    emptyOnboardingData,
    onboardingDraftKey,
    readOnboardingDraft,
    saveOnboardingDraft,
} from "@/components/onboarding/onboardingDraft";
import { useAuthStore } from "@/store/auth";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Onboarding } from "./Onboarding";

const { startSession } = vi.hoisted(() => ({ startSession: vi.fn() }));
vi.mock("@/hooks/useStartSession", () => ({ useStartSession: () => ({ startSession }) }));
vi.mock("@/components/shared/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/onboarding/OnboardingShell", () => ({
    OnboardingShell: ({ children }: { children: ReactNode }) => (
        <main id="main" tabIndex={-1}>
            {children}
        </main>
    ),
}));
vi.mock("@/components/onboarding/OnboardingStepView", () => ({
    OnboardingStepView: ({
        step,
        data,
        onNext,
        onBack,
        onUpdate,
    }: ComponentProps<typeof OnboardingStepView>) => (
        <>
            <p data-testid="step">{step}</p>
            <p data-testid="tutor">{data.blobatarId}</p>
            <button onClick={onNext}>next</button>
            <button onClick={onBack}>back</button>
            <button onClick={() => onUpdate({ blobatarId: "luna", learningMode: "grammar" })}>
                choose
            </button>
        </>
    ),
}));

const order = ["intro", "assessment", "goals", "schedule", "lesson"] as const;
const key = onboardingDraftKey("full", "learner");
function LocationProbe() {
    const navigate = useNavigate();
    return (
        <>
            <p data-testid="url">{useLocation().search}</p>
            <button onClick={() => navigate("/onboarding?step=assessment", { replace: true })}>
                placement-required
            </button>
        </>
    );
}
function show(route: string, flow: "full" | "session" = "full") {
    return renderWithProviders(
        <>
            <Onboarding flow={flow} />
            <LocationProbe />
        </>,
        { route }
    );
}

beforeEach(() => {
    resetStores();
    startSession.mockReset().mockResolvedValue(false);
    useAuthStore.setState({
        user: {
            id: "learner",
            name: "Learner",
            email: "learner@example.test",
            role: "user",
            emailVerified: true,
            onboardingCompleted: true,
        },
        completeOnboarding: vi.fn().mockResolvedValue(undefined),
    });
});

describe("Onboarding recovery", () => {
    it("updates a query-linked entry point and restores the later step on reload", () => {
        const view = show("/onboarding?step=assessment");
        fireEvent.click(screen.getByText("next"));
        expect(screen.getByTestId("step")).toHaveTextContent("goals");
        expect(screen.getByTestId("url")).toHaveTextContent("step=goals");
        expect(readOnboardingDraft(key, order)?.step).toBe("goals");
        const route = `/onboarding${screen.getByTestId("url").textContent}`;
        view.unmount();
        show(route);
        expect(screen.getByTestId("step")).toHaveTextContent("goals");
    });

    it("keeps the changed tutor and back step when reloading a tutor entry link", () => {
        const view = show("/session/new?tutor=kai", "session");
        fireEvent.click(screen.getByText("back"));
        fireEvent.click(screen.getByText("choose"));
        expect(screen.getByTestId("url")).toHaveTextContent("tutor=luna");
        const route = `/session/new${screen.getByTestId("url").textContent}`;
        view.unmount();
        show(route, "session");
        expect(screen.getByTestId("step")).toHaveTextContent("blobatar-selection");
        expect(screen.getByTestId("tutor")).toHaveTextContent("luna");
    });

    it("retains choices and the final step after a start failure, then permits retry", async () => {
        saveOnboardingDraft(key, {
            step: "lesson",
            data: { ...emptyOnboardingData(), blobatarId: "luna", learningMode: "grammar" },
        });
        const view = show("/onboarding");
        fireEvent.click(screen.getByText("next"));
        await screen.findByRole("alert");
        expect(readOnboardingDraft(key, order)?.data.blobatarId).toBe("luna");
        const route = `/onboarding${screen.getByTestId("url").textContent}`;
        view.unmount();
        show(route);
        fireEvent.click(screen.getByText("next"));
        await waitFor(() => expect(startSession).toHaveBeenCalledTimes(2));
    });

    it("blocks concurrent starts before the first request settles", async () => {
        startSession.mockReturnValue(new Promise<boolean>(() => undefined));
        show("/session/new?tutor=kai", "session");
        fireEvent.click(screen.getByText("choose"));
        fireEvent.click(screen.getByText("next"));
        fireEvent.click(screen.getByText("next"));
        expect(startSession).toHaveBeenCalledTimes(1);
        expect(screen.getByText("next")).toBeDisabled();
    });

    it("opens the required placement from a saved final step without losing choices", () => {
        saveOnboardingDraft(key, {
            step: "lesson",
            data: { ...emptyOnboardingData(), blobatarId: "luna", learningMode: "grammar" },
        });
        show("/onboarding?step=lesson");
        fireEvent.click(screen.getByText("placement-required"));
        expect(screen.getByTestId("step")).toHaveTextContent("assessment");
        expect(screen.getByTestId("tutor")).toHaveTextContent("luna");
    });
});
