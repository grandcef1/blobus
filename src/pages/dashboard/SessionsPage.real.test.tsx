// ARCHITECT: страница проверяется на моке useSessions — сервер здесь не нужен, контракт чтения уже
// покрыт server/routes/sessions.test.ts. Негативные проверки обязательны: пустой real-список без
// действия, ошибка с повтором, отсутствие моковых полей и ссылка на чат в реальной строке.

import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionsPage } from "@/pages/dashboard/SessionsPage";
import * as sessionApi from "@/api/sessions";
import { renderWithProviders } from "@/test/utils";
import type { SessionSummaryDto } from "@/api/sessions";
import type { SessionsResult } from "@/hooks/useSessions";
import type { EnhancedChatSession } from "@/types/session";
import { useAuthStore } from "@/store/auth";
import { ApiError } from "@/api/client";

const { useSessionsMock } = vi.hoisted(() => ({ useSessionsMock: vi.fn() }));

vi.mock("@/hooks/useSessions", () => ({ useSessions: useSessionsMock }));

const refetchMock = vi.fn(async () => undefined);

const SUMMARY_ID = "a1b2c3d4-0001-4000-8000-000000000001";

const SUMMARIES: SessionSummaryDto[] = [
    {
        id: SUMMARY_ID,
        title: null,
        tutorId: "miya",
        mode: "speaking",
        createdAt: "2026-11-18T09:00:00.000Z",
        updatedAt: "2026-11-18T09:30:00.000Z",
    },
];

const MOCK_SESSION: EnhancedChatSession = {
    id: "session-mock-1",
    userId: "user_1",
    title: "Практика разговора",
    createdAt: Date.parse("2026-11-18T09:00:00.000Z"),
    messages: [],
    repetitorId: "miya",
    learningMode: "speaking",
    progress: { completedLessons: 3, totalLessons: 10, wordsLearned: 28, streakDays: 7 },
    lastActivityAt: Date.parse("2026-11-18T09:30:00.000Z"),
};

interface RealResultOptions {
    readonly sessions?: SessionSummaryDto[];
    readonly isLoading?: boolean;
    readonly isError?: boolean;
    readonly error?: unknown;
}

// ARCHITECT: явные фабрики вместо спреда Partial: поля возвращаются заполненными, тип результата точный.
function realResult(options: RealResultOptions = {}): SessionsResult {
    return {
        kind: "real",
        sessions: options.sessions ?? [],
        isLoading: options.isLoading ?? false,
        isError: options.isError ?? false,
        error: options.error ?? null,
        refetch: refetchMock,
    };
}

function mockResult(sessions: EnhancedChatSession[]): SessionsResult {
    return {
        kind: "mock",
        sessions,
        isLoading: false,
        isError: false,
        error: null,
        refetch: refetchMock,
    };
}

beforeEach(() => {
    refetchMock.mockClear();
});

afterEach(() => {
    cleanup();
    useAuthStore.setState({ user: null });
    useSessionsMock.mockReset();
    vi.restoreAllMocks();
});

describe("SessionsPage на реальных сводках", () => {
    it("6.1 real empty: заголовок и описание есть, действия /session/new нет", () => {
        useSessionsMock.mockReturnValue(realResult());
        renderWithProviders(<SessionsPage />);

        expect(screen.getByText("Пока нет ни одной сессии")).toBeInTheDocument();
        expect(
            screen.getByText("Начните диалог с репетитором — он появится в этом списке.")
        ).toBeInTheDocument();
        expect(screen.queryByRole("link")).not.toBeInTheDocument();
    });

    it("6.2 real list: строка — ссылка на /app/chat/:id с именем блобатара, без моковых полей", () => {
        useSessionsMock.mockReturnValue(realResult({ sessions: SUMMARIES }));
        renderWithProviders(<SessionsPage />);

        const link = screen.getByRole("link", { name: /Мия · Разговор/ });

        // ARCHITECT: реальная сессия открывает чат так же, как мок-карточка: раздел «Сессии» — вход в тему.
        expect(link).toHaveAttribute("href", `/app/chat/${SUMMARY_ID}`);
        expect(screen.getByRole("heading", { name: "Мия · Разговор" })).toBeInTheDocument();
        expect(screen.queryByText("Завершена")).not.toBeInTheDocument();
        expect(screen.queryByText("В процессе")).not.toBeInTheDocument();
        expect(screen.queryByText("Уровень не задан")).not.toBeInTheDocument();
        expect(screen.queryByText(/\d+ из \d+/)).not.toBeInTheDocument();
    });

    it("6.3 real error: ErrorState, кнопка повтора вызывает refetch", async () => {
        const user = userEvent.setup();
        useSessionsMock.mockReturnValue(realResult({ isError: true, error: new Error("boom") }));
        renderWithProviders(<SessionsPage />);

        expect(screen.getByRole("alert")).toBeInTheDocument();
        expect(screen.getByText("Не удалось загрузить данные")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Обновить" }));

        expect(refetchMock).toHaveBeenCalledTimes(1);
    });

    it("6.4 real loading: показывается скелетон, а не список", () => {
        useSessionsMock.mockReturnValue(realResult({ isLoading: true }));
        const { container } = renderWithProviders(<SessionsPage />);

        expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
        expect(screen.queryByRole("heading", { name: "История занятий" })).not.toBeInTheDocument();
    });

    it("6.6 своё название сессии показывается вместо производного заголовка", () => {
        useSessionsMock.mockReturnValue(
            realResult({
                sessions: [{ ...SUMMARIES[0], title: "Подготовка к собеседованию" }],
            })
        );
        renderWithProviders(<SessionsPage />);

        expect(
            screen.getByRole("heading", { name: "Подготовка к собеседованию" })
        ).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Мия · Разговор" })).not.toBeInTheDocument();
    });

    it("6.7 mock: рендерится SessionCard, пустой список сохраняет действие /session/new", () => {
        useSessionsMock.mockReturnValue(mockResult([{ ...MOCK_SESSION, targetLevel: "A2" }]));
        renderWithProviders(<SessionsPage />);
        expect(screen.getByText(MOCK_SESSION.title)).toBeInTheDocument();
        expect(screen.queryByText(/A2/)).toBeNull();

        cleanup();

        useSessionsMock.mockReturnValue(mockResult([]));
        renderWithProviders(<SessionsPage />);

        expect(screen.getByRole("link", { name: "Новая сессия" })).toHaveAttribute(
            "href",
            "/session/new"
        );
    });

    it("ищет в сводках, подгружает более ранние по курсору и открывает прямую ссылку", async () => {
        useAuthStore.setState({
            user: {
                id: "history-owner",
                name: "Learner",
                email: "learner@example.test",
                role: "user",
                emailVerified: true,
            },
        });
        const user = userEvent.setup();
        const sessions = Array.from({ length: 50 }, (_, i) => ({
            ...SUMMARIES[0],
            id: "session-" + i,
            title: "Тема " + i,
        }));
        useSessionsMock.mockReturnValue(realResult({ sessions }));
        const earlier = vi
            .spyOn(sessionApi, "fetchEarlierSessions")
            .mockResolvedValue([{ ...SUMMARIES[0], title: "Путешествие" }]);
        renderWithProviders(<SessionsPage />);
        expect(earlier).not.toHaveBeenCalled();
        const search = screen.getByRole("searchbox");
        await user.type(search, "путеш");
        expect(screen.getByRole("status")).toHaveTextContent("совпадений нет");
        await user.click(screen.getByRole("button", { name: "Показать более ранние сессии" }));
        const link = await screen.findByRole("link", { name: /Путешествие/ });
        expect(earlier).toHaveBeenCalledWith({
            id: "session-49",
            createdAt: sessions[49].createdAt,
        });
        expect(link).toHaveAttribute("href", "/app/chat/" + SUMMARY_ID);
        expect(link.querySelector("time")).toHaveAttribute("datetime", SUMMARIES[0].createdAt);
        expect(link.querySelector("button")).toBeNull();
        expect(screen.queryByRole("button", { name: "Показать более ранние сессии" })).toBeNull();
    });

    it("сохраняет загруженные страницы при отказе следующей и повторяет её курсор", async () => {
        const user = userEvent.setup();
        useAuthStore.setState({
            user: {
                id: "history-owner",
                name: "Learner",
                email: "learner@example.test",
                role: "user",
                emailVerified: true,
            },
        });
        const first = Array.from({ length: 50 }, (_, i) => ({
            ...SUMMARIES[0],
            id: "first-" + i,
            title: "Первая " + i,
        }));
        const second = Array.from({ length: 50 }, (_, i) => ({
            ...SUMMARIES[0],
            id: "second-" + i,
            title: "Ранняя " + i,
        }));
        useSessionsMock.mockReturnValue(realResult({ sessions: first }));
        const earlier = vi
            .spyOn(sessionApi, "fetchEarlierSessions")
            .mockResolvedValueOnce(second)
            .mockRejectedValueOnce(new Error("unavailable"))
            .mockResolvedValueOnce([]);
        renderWithProviders(<SessionsPage />);
        await user.click(screen.getByRole("button", { name: "Показать более ранние сессии" }));
        await screen.findByRole("heading", { name: "Ранняя 49" });
        await user.click(screen.getByRole("button", { name: "Показать более ранние сессии" }));
        await screen.findByRole("alert");
        expect(screen.getByRole("heading", { name: "Первая 0" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Ранняя 49" })).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Обновить" }));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect(earlier).toHaveBeenNthCalledWith(3, {
            id: "second-49",
            createdAt: second[49].createdAt,
        });
        expect(screen.queryByRole("button", { name: "Показать более ранние сессии" })).toBeNull();
    });

    it("обрабатывает истёкшую авторизацию дополнительных страниц", async () => {
        const user = userEvent.setup();
        useAuthStore.setState({
            user: {
                id: "history-owner",
                name: "Learner",
                email: "learner@example.test",
                role: "user",
                emailVerified: true,
            },
        });
        useSessionsMock.mockReturnValue(
            realResult({
                sessions: Array.from({ length: 50 }, (_, i) => ({
                    ...SUMMARIES[0],
                    id: "first-" + i,
                })),
            })
        );
        vi.spyOn(sessionApi, "fetchEarlierSessions").mockRejectedValue(
            new ApiError(401, "UNAUTHORIZED")
        );
        renderWithProviders(<SessionsPage />);
        await user.click(screen.getByRole("button", { name: "Показать более ранние сессии" }));
        await waitFor(() => expect(useAuthStore.getState().user).toBeNull());
    });

    it("не переносит ранние страницы в кэш другого владельца", async () => {
        const user = userEvent.setup();
        const owner = {
            id: "history-owner",
            name: "Learner",
            email: "learner@example.test",
            role: "user" as const,
            emailVerified: true,
        };
        useAuthStore.setState({ user: owner });
        const first = Array.from({ length: 50 }, (_, i) => ({ ...SUMMARIES[0], id: "first-" + i }));
        useSessionsMock.mockReturnValue(realResult({ sessions: first }));
        vi.spyOn(sessionApi, "fetchEarlierSessions")
            .mockResolvedValueOnce([{ ...SUMMARIES[0], title: "Только первый владелец" }])
            .mockResolvedValue([]);
        renderWithProviders(<SessionsPage />);
        await user.click(screen.getByRole("button", { name: "Показать более ранние сессии" }));
        await screen.findByRole("heading", { name: "Только первый владелец" });
        act(() => useAuthStore.setState({ user: { ...owner, id: "another-owner" } }));
        await waitFor(() =>
            expect(screen.queryByRole("heading", { name: "Только первый владелец" })).toBeNull()
        );
    });
});
