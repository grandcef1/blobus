// ARCHITECT: старт сессии — развилка мок/реал с разной навигацией, поэтому проверяются обе ветки, отказ
// без выбранных данных и ошибка создания. Паттерн моков — как в src/hooks/useVocabulary.test.ts: api-слой
// мокается точечно, real-режим через vi.stubEnv + vi.resetModules + динамический import.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import type { SessionSummaryDto } from "@/api/sessions";

const {
    createSessionMock,
    createSessionSummaryMock,
    getResultMock,
    fetchPlacementResultDtoMock,
    levelForModeMock,
    navigateMock,
    toastErrorMock,
    tMock,
    i18nMock,
} = vi.hoisted(() => ({
    createSessionMock: vi.fn(),
    createSessionSummaryMock: vi.fn(),
    getResultMock: vi.fn(),
    fetchPlacementResultDtoMock: vi.fn(),
    levelForModeMock: vi.fn(),
    navigateMock: vi.fn(),
    toastErrorMock: vi.fn(),
    tMock: (key: string) => key,
    i18nMock: { language: "ru" },
}));

vi.mock("@/api/sessions", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/api/sessions")>();
    return {
        ...actual,
        createSession: createSessionMock,
        createSessionSummary: createSessionSummaryMock,
    };
});

vi.mock("@/api/placement", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/api/placement")>();
    return {
        ...actual,
        getResult: getResultMock,
        fetchPlacementResultDto: fetchPlacementResultDtoMock,
    };
});

vi.mock("@/lib/placement", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/placement")>();
    return { ...actual, levelForMode: levelForModeMock };
});

vi.mock("@/store/toast", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/store/toast")>();
    return { ...actual, toast: { ...actual.toast, error: toastErrorMock } };
});

vi.mock("react-router-dom", async (importOriginal) => {
    const actual = await importOriginal<typeof import("react-router-dom")>();
    return { ...actual, useNavigate: () => navigateMock };
});

vi.mock("react-i18next", async (importOriginal) => {
    const actual = await importOriginal<typeof import("react-i18next")>();
    return { ...actual, useTranslation: () => ({ t: tMock, i18n: i18nMock }) };
});

const CREATED: SessionSummaryDto = {
    id: "a1b2c3d4-0004-4000-8000-000000000004",
    title: null,
    tutorId: "nova",
    mode: "grammar",
    createdAt: "2026-11-21T09:00:00.000Z",
    updatedAt: "2026-11-21T09:00:00.000Z",
};

// ARCHITECT: результат теста уровня — входной гейт real-ветки: без него сессия не создаётся (server/routes/chat.ts).
const PLACEMENT = { level: "B1", score: 58, createdAt: "2026-11-20T09:00:00.000Z" } as const;

let queryClient: QueryClient;
let invalidateSpy: ReturnType<typeof vi.spyOn>;

function Wrapper({ children }: { readonly children: ReactNode }): ReactElement {
    return createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(MemoryRouter, null, children)
    );
}

// ARCHITECT: свежий реестр модулей на тест: USE_MOCKS читается при импорте хука.
async function loadHook(): Promise<{
    useStartSession: typeof import("@/hooks/useStartSession").useStartSession;
    ApiError: typeof import("@/api/client").ApiError;
}> {
    vi.resetModules();
    const client = await import("@/api/client");
    const hook = await import("@/hooks/useStartSession");

    return { useStartSession: hook.useStartSession, ApiError: client.ApiError };
}

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    fetchPlacementResultDtoMock.mockResolvedValue(PLACEMENT);
});

afterEach(() => {
    createSessionMock.mockReset();
    createSessionSummaryMock.mockReset();
    getResultMock.mockReset();
    fetchPlacementResultDtoMock.mockReset();
    levelForModeMock.mockReset();
    navigateMock.mockReset();
    toastErrorMock.mockReset();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
    invalidateSpy.mockRestore();
});

describe("useStartSession", () => {
    it("keeps setup in place after a temporary failure and allows a deliberate retry", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        const { useStartSession, ApiError } = await loadHook();
        createSessionSummaryMock
            .mockRejectedValueOnce(new ApiError(503, "Unavailable"))
            .mockResolvedValueOnce(CREATED);
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });
        await act(async () => {
            expect(
                await result.current.startSession("nova", "grammar", { stayOnError: true })
            ).toBe(false);
        });
        expect(navigateMock).not.toHaveBeenCalled();
        expect(toastErrorMock).toHaveBeenCalledWith("sessions.create.error");
        await act(async () => {
            expect(
                await result.current.startSession("nova", "grammar", { stayOnError: true })
            ).toBe(true);
        });
        expect(createSessionSummaryMock).toHaveBeenNthCalledWith(2, {
            tutorId: "nova",
            mode: "grammar",
        });
        expect(navigateMock).toHaveBeenCalledWith(`/app/chat/${CREATED.id}`, { replace: true });
    });

    it.each([
        ["LESSON_QUOTA", "quota.dailyLesson"],
        ["LESSON_QUOTA_MONTHLY", "quota.monthlyLesson"],
    ])("показывает конкретную квоту %s и путь к своим сессиям", async (code, key) => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        const { useStartSession, ApiError } = await loadHook();
        createSessionSummaryMock.mockRejectedValue(new ApiError(429, "Request failed", { code }));
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        expect(toastErrorMock).toHaveBeenCalledWith(key, undefined, {
            label: "sessions.title",
            onClick: expect.any(Function),
        });
        expect(navigateMock).toHaveBeenCalledWith("/app/sessions", { replace: true });
        const action = toastErrorMock.mock.calls[0]?.[2] as { onClick: () => void };
        action.onClick();
        expect(navigateMock).toHaveBeenLastCalledWith("/app/sessions");
        expect(createSessionSummaryMock).toHaveBeenCalledTimes(1);
        expect(invalidateSpy).not.toHaveBeenCalled();
    });

    it("ограничение частоты создания не выдаётся за квоту урока", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        const { useStartSession, ApiError } = await loadHook();
        createSessionSummaryMock.mockRejectedValue(
            new ApiError(429, "Request failed", { code: "RATE_LIMITED" })
        );
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });
        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });
        expect(toastErrorMock).toHaveBeenCalledWith("errors.tooManyAttempts");
        expect(navigateMock).toHaveBeenCalledWith("/app/sessions", { replace: true });
    });

    it("4.1 мок-режим: createSession с targetLevel и переход в чат", async () => {
        createSessionMock.mockReturnValue({ id: "session-mock-9" });
        levelForModeMock.mockReturnValue("B1");
        getResultMock.mockReturnValue(null);
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("miya", "speaking");
        });

        expect(createSessionMock).toHaveBeenCalledWith({
            repetitorId: "miya",
            learningMode: "speaking",
            targetLevel: "B1",
        });
        expect(navigateMock).toHaveBeenCalledWith("/app/chat/session-mock-9", { replace: true });
        expect(createSessionSummaryMock).not.toHaveBeenCalled();
    });

    it("4.2 real-режим: гейт пройден, сводка без targetLevel, инвалидация, переход в чат", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        createSessionSummaryMock.mockResolvedValue(CREATED);
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        expect(fetchPlacementResultDtoMock).toHaveBeenCalled();
        expect(createSessionSummaryMock).toHaveBeenCalledWith({ tutorId: "nova", mode: "grammar" });
        // ARCHITECT: ключ ["sessions"] общий со списком, сайдбаром и кэшем чата — инвалидация обновляет все.
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["sessions"] });
        expect(navigateMock).toHaveBeenCalledWith(`/app/chat/${CREATED.id}`, { replace: true });
        expect(createSessionMock).not.toHaveBeenCalled();
    });

    it("4.2а без результата теста: сессия не создаётся, переход к прохождению теста", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        fetchPlacementResultDtoMock.mockResolvedValue(null);
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        expect(createSessionSummaryMock).not.toHaveBeenCalled();
        expect(toastErrorMock).toHaveBeenCalledWith("sessions.create.noPlacement");
        expect(navigateMock).toHaveBeenCalledWith("/onboarding?step=assessment", { replace: true });
    });

    it("4.3 real ошибка создания: тост и переход в список", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        createSessionSummaryMock.mockRejectedValue(new Error("boom"));
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        expect(toastErrorMock).toHaveBeenCalledWith("sessions.create.error");
        expect(navigateMock).toHaveBeenCalledWith("/app/sessions", { replace: true });
    });

    it("4.4 нет репетитора или режима: создание не вызывается, переход в список", async () => {
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession(null, "speaking");
        });
        await act(async () => {
            await result.current.startSession("miya", null);
        });

        expect(createSessionMock).not.toHaveBeenCalled();
        expect(createSessionSummaryMock).not.toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledTimes(2);
        expect(navigateMock).toHaveBeenNthCalledWith(1, "/app/sessions", { replace: true });
        expect(navigateMock).toHaveBeenNthCalledWith(2, "/app/sessions", { replace: true });
    });

    it("4.5 real 401: переход в список, generic-тоста нет — expiry отдаётся useSessions", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        const { useStartSession, ApiError } = await loadHook();
        createSessionSummaryMock.mockRejectedValue(new ApiError(401, "Unauthorized"));
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        // ARCHITECT: один тост на 401: generic-тост не показываем — терминальный тост даёт useAuthExpiry на списке.
        expect(toastErrorMock).not.toHaveBeenCalled();
        expect(navigateMock).toHaveBeenCalledWith("/app/sessions", { replace: true });
    });

    it("4.6 двойной вызов: создание выполняется ровно один раз", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        let resolveCreate: (value: SessionSummaryDto) => void = () => undefined;
        createSessionSummaryMock.mockReturnValue(
            new Promise<SessionSummaryDto>((resolve) => {
                resolveCreate = resolve;
            })
        );
        const { useStartSession } = await loadHook();
        const { result } = renderHook(() => useStartSession(), { wrapper: Wrapper });

        let first: Promise<boolean> = Promise.resolve(false);

        await act(async () => {
            // ARCHITECT: второй клик приходит до навигации — гард inFlight его игнорирует.
            first = result.current.startSession("nova", "grammar");
            void result.current.startSession("nova", "grammar");
        });

        expect(createSessionSummaryMock).toHaveBeenCalledTimes(1);

        await act(async () => {
            resolveCreate(CREATED);
            await first;
        });

        expect(navigateMock).toHaveBeenCalledWith(`/app/chat/${CREATED.id}`, { replace: true });

        // ARCHITECT: finally снимает гард: следующий осознанный старт снова создаёт сессию.
        createSessionSummaryMock.mockResolvedValue(CREATED);
        await act(async () => {
            await result.current.startSession("nova", "grammar");
        });

        expect(createSessionSummaryMock).toHaveBeenCalledTimes(2);
    });
});
