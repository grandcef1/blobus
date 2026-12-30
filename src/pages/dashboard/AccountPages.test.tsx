import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfilePage } from "./ProfilePage";
import { TutorsPage } from "./TutorsPage";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/store/auth";
import type { ProfileQueryResult } from "@/hooks/useProfile";
import type { ProgressResult } from "@/hooks/useProgress";
import { MOCK_PROFILE } from "@/api/profile";
import { DEFAULT_SETTINGS } from "@/api/settings";

const mocks = vi.hoisted(() => ({
    profile: vi.fn(),
    progress: vi.fn(),
    settings: vi.fn(),
    tutors: vi.fn(),
}));
vi.mock("@/lib/env", async (original) => ({
    ...(await original<typeof import("@/lib/env")>()),
    USE_MOCKS: false,
}));
vi.mock("@/hooks/useProfile", () => ({ useProfile: mocks.profile }));
vi.mock("@/hooks/useProgress", () => ({ useProgress: mocks.progress }));
vi.mock("@/api/settings", async (original) => ({
    ...(await original<typeof import("@/api/settings")>()),
    fetchSettings: mocks.settings,
}));
vi.mock("@/api/tutors", () => ({ fetchTutors: mocks.tutors }));
vi.mock("@/live/TutorGallery", () => ({ TutorGallery: () => <div data-testid="gallery" /> }));
vi.mock("./ProfileAvatar", () => ({ ProfileAvatar: () => null }));
vi.mock("./ProfileNameEdit", () => ({
    ProfileNameEdit: ({ displayName }: { displayName: string }) => <h2>{displayName}</h2>,
}));
vi.mock("./ProfileEmailRow", () => ({ ProfileEmailRow: () => null }));

const owner = {
    id: "profile-owner",
    name: "Learner",
    email: "learner@example.test",
    role: "user" as const,
    emailVerified: true,
};
const profileRefetch = vi.fn(async () => undefined);
const progressRefetch = vi.fn(async () => undefined);
const profile: ProfileQueryResult = {
    profile: MOCK_PROFILE,
    memberSinceLabel: "Ноябрь 2026",
    isLoading: false,
    isError: false,
    error: null,
    refetch: profileRefetch,
};
const progress: ProgressResult = {
    progress: {
        level: "A2",
        score: 61,
        sessionsTotal: 7,
        messagesTotal: 17,
        wordsTotal: 23,
        wordsDueToday: 0,
        streakDays: 0,
        weeklyActivity: [],
        recentSessions: [],
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: progressRefetch,
};

beforeEach(() => {
    resetStores();
    useAuthStore.setState({ user: owner });
    mocks.profile.mockReturnValue(profile);
    mocks.progress.mockReturnValue(progress);
    mocks.settings.mockResolvedValue({ ...DEFAULT_SETTINGS, plan: "pro" });
    mocks.tutors.mockResolvedValue([]);
});
afterEach(() => {
    cleanup();
    resetStores();
    vi.clearAllMocks();
});

describe("Account page data states", () => {
    it("показывает фактический план из settings, счётчики и балл без уровня", async () => {
        renderWithProviders(<ProfilePage />);
        const plan = await screen.findByRole("link", { name: /Blobus Pro/ });
        expect(plan).toHaveAttribute("href", "/app/billing");
        expect(screen.queryByText(/Blobus Free|A2/)).toBeNull();
        expect(screen.getByText("7")).toBeInTheDocument();
        expect(screen.getByText("Балл теста: 61 из 100")).toBeInTheDocument();
    });

    it("ошибка прогресса не остаётся скелетоном, повторяет источники профиля", async () => {
        const user = userEvent.setup();
        mocks.progress.mockReturnValue({ ...progress, progress: null, isError: true });
        renderWithProviders(<ProfilePage />);
        await screen.findByRole("alert");
        await user.click(screen.getByRole("button", { name: "Обновить" }));
        expect(profileRefetch).toHaveBeenCalledOnce();
        expect(progressRefetch).toHaveBeenCalledOnce();
        expect(screen.queryByText(/Blobus Free/)).toBeNull();
    });

    it("ошибка настроек не подставляет бесплатный план и допускает повтор", async () => {
        const user = userEvent.setup();
        mocks.settings.mockRejectedValueOnce(new Error("unavailable"));
        renderWithProviders(<ProfilePage />);
        await screen.findByRole("alert");
        expect(screen.queryByText(/Blobus Free/)).toBeNull();
        await user.click(screen.getByRole("button", { name: "Обновить" }));
        await screen.findByRole("link", { name: /Blobus Pro/ });
    });

    it("не сохраняет тариф предыдущего владельца при смене аккаунта", async () => {
        mocks.settings
            .mockResolvedValueOnce({ ...DEFAULT_SETTINGS, plan: "pro" })
            .mockResolvedValue(DEFAULT_SETTINGS);
        renderWithProviders(<ProfilePage />);
        await screen.findByRole("link", { name: /Blobus Pro/ });
        act(() => useAuthStore.setState({ user: { ...owner, id: "second-owner" } }));
        await screen.findByRole("link", { name: /Blobus Free/ });
        expect(screen.queryByText("Blobus Pro")).toBeNull();
        expect(mocks.settings).toHaveBeenCalledTimes(2);
    });

    it("отказ каталога репетиторов показывает повтор вместо вечного ожидания", async () => {
        const user = userEvent.setup();
        mocks.tutors.mockRejectedValueOnce(new Error("unavailable"));
        renderWithProviders(<TutorsPage />);
        await screen.findByRole("alert");
        await user.click(screen.getByRole("button", { name: "Обновить" }));
        await waitFor(() => expect(mocks.tutors).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect(screen.queryByTestId("gallery")).toBeNull();
    });
});
