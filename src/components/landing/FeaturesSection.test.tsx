import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { useAuthStore } from "@/store/auth";
import { renderWithProviders, resetStores } from "@/test/utils";
import { FeaturesSection } from "./FeaturesSection";
import { sample } from "./how-it-works/sample";
import ru from "@/locales/ru/landing.json";
import goals from "./goals/ru.json";

const progress = vi.hoisted(() => vi.fn());
vi.mock("@/api/progress", () => ({ fetchProgressDto: progress }));
const student = {
    id: "learner",
    email: "learner@example.test",
    name: "Learner",
    role: "user" as const,
    onboardingCompleted: true,
    emailVerified: true,
};
const goal = goals.goals.modes.speaking;

beforeEach(() => {
    resetStores();
    progress.mockReset();
});

it("keeps the tutor and mode on the guest CTA and shows each interview step", async () => {
    const user = userEvent.setup();
    const view = renderWithProviders(<FeaturesSection />);
    await user.click(screen.getByRole("radio", { name: "Кай" }));
    await user.click(screen.getByRole("radio", { name: goals.goals.modes.grammar.label }));
    expect(screen.getByRole("link", { name: goals.goals.modes.grammar.cta })).toHaveAttribute(
        "href",
        "/onboarding?from=landing&tutor=kai&mode=grammar"
    );
    const story = within(view.container.querySelector("#how-it-works")! as HTMLElement);
    expect(story.getByText(sample.first)).toBeVisible();
    for (let i = 0; i < 4; i++)
        await user.click(story.getByRole("button", { name: ru.howItWorks.next }));
    expect(story.getByText(sample.independent)).toBeVisible();
    expect(story.getByText(sample.next)).toBeVisible();
    expect(story.getByRole("link")).toHaveAttribute(
        "href",
        "/onboarding?from=landing&tutor=kai&mode=interview"
    );
    expect(progress).not.toHaveBeenCalled();
});

it("resumes unfinished setup without fetching sessions or overwriting its defaults", () => {
    useAuthStore.setState({ user: { ...student, onboardingCompleted: false } });
    renderWithProviders(<FeaturesSection />);
    expect(screen.getByRole("link", { name: ru.cta.setup })).toHaveAttribute(
        "href",
        "/onboarding?from=landing"
    );
    expect(progress).not.toHaveBeenCalled();
});

it("resumes only a confirmed active session", async () => {
    useAuthStore.setState({ user: student });
    progress.mockResolvedValue({ study: { resume: { id: "active-lesson", status: "active" } } });
    renderWithProviders(<FeaturesSection />);
    expect(await screen.findByRole("link", { name: ru.cta.resume })).toHaveAttribute(
        "href",
        "/app/chat/active-lesson"
    );
    expect(progress).toHaveBeenCalledTimes(1);
});

it("starts a new lesson when only completed sessions are present", async () => {
    useAuthStore.setState({ user: student });
    progress.mockResolvedValue({
        study: { resume: null },
        recentSessions: [{ id: "old", status: "completed" }],
    });
    renderWithProviders(<FeaturesSection />);
    expect(await screen.findByRole("link", { name: goal.cta })).toHaveAttribute(
        "href",
        "/session/new?from=landing&mode=speaking"
    );
});

it("returns to the guest path after terminal session expiry", async () => {
    useAuthStore.setState({ user: student });
    progress.mockRejectedValue(new ApiError(401, "Session expired"));
    renderWithProviders(<FeaturesSection />);
    expect(await screen.findByRole("link", { name: goal.cta })).toHaveAttribute(
        "href",
        "/onboarding?from=landing&mode=speaking"
    );
    expect(useAuthStore.getState().user).toBeNull();
});
