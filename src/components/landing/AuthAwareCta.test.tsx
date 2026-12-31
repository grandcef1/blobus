import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = { id: "fixture-a", email: "герман@example.test", onboardingCompleted: true };
const profile = {
    displayName: "DRIP",
    locale: "ru",
    memberSince: "2026-03-01T10:00:00Z",
    dailyMinutes: 20,
    onboardingCompleted: true,
    avatarUrl: "/fixture-a.png",
    providerAvatarUrl: "/provider.png",
};
const next = {
    user: { ...user, id: "fixture-b", onboardingCompleted: false },
    profile: { ...profile, displayName: "Рита", avatarUrl: null, onboardingCompleted: false },
};
const path = "/api/profile?session=1";
const network = vi.fn<(url: string) => Promise<Response>>();

function pending() {
    let finish!: (response: Response) => void;
    const promise = new Promise<Response>((resolve) => {
        finish = resolve;
    });
    network.mockReturnValueOnce(promise);
    return finish;
}

async function mount() {
    const auth = await import("@/store/auth");
    const { queryClient } = await import("@/lib/query-client");
    const { AuthAwareCta } = await import("./AuthAwareCta");
    const { useAuthStorageSync } = await import("@/hooks/useAuthStorageSync");
    function Probe() {
        useAuthStorageSync();
        return (
            <AuthAwareCta>
                <button>Войти</button>
            </AuthAwareCta>
        );
    }
    const view = render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter>
                <Probe />
            </MemoryRouter>
        </QueryClientProvider>
    );
    return { ...view, ...auth, queryClient };
}

beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.stubEnv("VITE_AUTH_MODE", "real");
    vi.stubGlobal("fetch", network);
});

afterEach(() => {
    network.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("шапка лендинга с реальной схемой cookie-сессии", () => {
    it("показывает сразу профиль без имени из почты, гостевых действий и второго запроса", async () => {
        const finish = pending();
        const { container, useAuthStore, queryClient } = await mount();
        expect(container.querySelector("[aria-busy=true]")).not.toBeNull();
        expect(container.querySelector("img, svg, button, a")).toBeNull();
        await act(async () => finish(Response.json({ user, profile })));
        expect(screen.getByText("DRIP")).toBeInTheDocument();
        expect(screen.queryByText("Герман")).toBeNull();
        expect(screen.getByRole("img")).toHaveAttribute("src", profile.avatarUrl);
        expect(screen.getByRole("img")).toHaveClass("opacity-0");
        expect(container.querySelector("a .lucide-user")).toBeNull();
        fireEvent.load(screen.getByRole("img"));
        expect(screen.getByRole("img")).not.toHaveClass("opacity-0");
        expect(network.mock.calls.map(([url]) => url)).toEqual([path]);
        fireEvent.error(screen.getByRole("img"));
        expect(screen.queryByRole("img")).toBeNull();
        expect(container.querySelector("a .lucide-user")).not.toBeNull();
        expect(screen.getByText("DRIP")).toBeInTheDocument();
        expect(network).toHaveBeenCalledTimes(1);

        network.mockImplementation(async () => Response.json({ status: "ok" }));
        fireEvent.click(screen.getByRole("button", { name: "Выйти из аккаунта" }));
        expect(useAuthStore.getState().user).toBeNull();
        expect(queryClient.getQueryData(["profile", user.id])).toBeUndefined();
        expect(screen.getByText("Войти")).toBeInTheDocument();
        expect(screen.queryByText("DRIP")).toBeNull();
    });

    it("после смены аккаунта не показывает старый чип, даже если новый профиль недоступен", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        network.mockResolvedValueOnce(Response.json({ user, profile }));
        const { AUTH_STORAGE_KEY, queryClient, container } = await mount();
        await screen.findByText("DRIP");
        const delayed = pending();
        act(() => {
            window.dispatchEvent(
                new StorageEvent("storage", {
                    key: AUTH_STORAGE_KEY,
                    newValue: "session-changed",
                })
            );
        });
        expect(screen.queryByText("DRIP")).toBeNull();
        expect(queryClient.getQueryData(["profile", user.id])).toBeUndefined();
        expect(container.querySelector("img, a, button")).toBeNull();
        network
            .mockResolvedValueOnce(Response.json({ user: next.user }))
            .mockResolvedValueOnce(Response.json({}, { status: 500 }));
        await act(async () => delayed(Response.json({}, { status: 500 })));
        expect(await screen.findByText("Продолжить обучение")).toBeInTheDocument();
        expect(screen.queryByText("Герман")).toBeNull();
        expect(screen.queryByText("DRIP")).toBeNull();
        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByRole("button", { name: "Выйти из аккаунта" })).toBeEnabled();
    });

    it("перепроверяет смену аккаунта по куке и отбрасывает запоздалый профиль", async () => {
        const delayed = pending();
        const { AUTH_STORAGE_KEY, useAuthStore, queryClient } = await mount();
        network.mockResolvedValueOnce(Response.json(next));
        await act(async () => {
            window.dispatchEvent(
                new StorageEvent("storage", {
                    key: AUTH_STORAGE_KEY,
                    newValue: JSON.stringify({ state: { user: { id: "forged" } } }),
                })
            );
        });
        expect(screen.getByText("Рита").closest("a")).toHaveAttribute("href", "/onboarding");
        expect(screen.getByRole("img")).toHaveAttribute("src", profile.providerAvatarUrl);
        await act(async () => delayed(Response.json({ user, profile })));
        expect(useAuthStore.getState().user?.id).toBe(next.user.id);
        expect(queryClient.getQueryData(["profile", user.id])).toBeUndefined();
        expect(screen.queryByText("DRIP")).toBeNull();
        expect(network).toHaveBeenCalledTimes(2);

        act(() =>
            window.dispatchEvent(
                new StorageEvent("storage", {
                    key: AUTH_STORAGE_KEY,
                    newValue: "signed-out",
                })
            )
        );
        expect(screen.queryByText("Рита")).toBeNull();
        expect(queryClient.getQueryData(["profile", next.user.id])).toBeUndefined();
        expect(screen.getByText("Войти")).toBeInTheDocument();
    });

    it("не восстанавливает аккаунт после выхода во время проверки", async () => {
        const delayed = pending();
        const { useAuthStore, queryClient } = await mount();
        network.mockImplementation(async () => Response.json({ status: "ok" }));
        act(() => useAuthStore.getState().signOut());
        await act(async () => delayed(Response.json({ user, profile })));
        expect(screen.getByText("Войти")).toBeInTheDocument();
        expect(queryClient.getQueryData(["profile", user.id])).toBeUndefined();
        expect(useAuthStore.getState().user).toBeNull();
    });

    it.each([false, true])("после 401 однократно обновляет сессию, успех %s", async (renewed) => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        network.mockImplementation(async (url) => {
            if (url === "/api/auth/csrf") return Response.json({ status: "ok" });
            if (url === "/api/auth/refresh" && renewed) return Response.json({ status: "ok" });
            if (url === path && renewed && network.mock.calls.length > 1) {
                return Response.json({ user, profile });
            }
            return Response.json({}, { status: 401 });
        });
        await mount();
        await screen.findByText(renewed ? "DRIP" : "Войти");
        const urls = network.mock.calls.map(([url]) => url);
        expect(urls.filter((url) => url === "/api/auth/refresh")).toHaveLength(1);
        expect(urls.filter((url) => url === path)).toHaveLength(renewed ? 2 : 1);
        expect(urls).not.toContain("/api/auth/me");
    });

    it("совместим со старым сервером и не показывает неподтверждённое имя", async () => {
        network
            .mockResolvedValueOnce(Response.json({ profile: next.profile }))
            .mockResolvedValueOnce(Response.json({ user }));
        const delayed = pending();
        const { container } = await mount();
        await waitFor(() => expect(network).toHaveBeenCalledTimes(3));
        expect(container.querySelector("img, svg, button, a")).toBeNull();
        expect(screen.queryByText("Герман")).toBeNull();
        expect(screen.queryByText("Рита")).toBeNull();
        await act(async () => delayed(Response.json({ profile })));
        expect(await screen.findByText("DRIP")).toBeInTheDocument();
    });
});
