// ARCHITECT: регресс прод-бага «Обзор не грузится». Причина была в составе payload: старый API не отдаёт часть
// полей (у recentSessions нет title, может не быть недели и балла), и страница падала в RouteErrorBoundary.
// Плюс ошибка запроса обязана показывать состояние ошибки с повтором, а не бесконечный скелетон.

import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { renderWithProviders } from "@/test/utils";
import type { ProgressDto } from "@/api/progress";
import type { ProgressResult } from "@/hooks/useProgress";

const { useProgressMock } = vi.hoisted(() => ({ useProgressMock: vi.fn() }));

vi.mock("@/hooks/useProgress", () => ({ useProgress: useProgressMock }));

const refetchMock = vi.fn(async () => undefined);

/** Ответ сервера как объект: тест подаёт и полный payload, и урезанный старый — оба без any. */
function result(progress: unknown, isError = false): ProgressResult {
    return {
        progress: progress as ProgressDto | null,
        isLoading: false,
        isError,
        error: isError ? new Error("boom") : null,
        refetch: refetchMock,
    };
}

const LEGACY_SESSION = {
    id: "a1b2c3d4-0001-4000-8000-000000000001",
    tutorId: "miya",
    mode: "speaking",
    createdAt: "2026-11-18T09:00:00.000Z",
    updatedAt: "2026-11-18T09:30:00.000Z",
};

afterEach(() => {
    useProgressMock.mockReset();
    refetchMock.mockClear();
});

describe("Обзор: устойчивость к частичному payload", () => {
    it("8.1 сессия без title показывает производный заголовок и не роняет страницу", () => {
        useProgressMock.mockReturnValue(
            result({
                sessionsTotal: 3,
                messagesTotal: 12,
                wordsTotal: 5,
                wordsDueToday: 1,
                streakDays: 2,
                recentSessions: [LEGACY_SESSION],
            })
        );

        renderWithProviders(<DashboardPage />);

        expect(screen.getByRole("heading", { name: "Обзор" })).toBeInTheDocument();
        // заголовок собран из репетитора и режима: сервер название не прислал
        expect(screen.getAllByText("Мия · Разговор").length).toBeGreaterThan(0);
        expect(screen.queryByText(/undefined/)).toBeNull();
        // Уровень больше не входит в обзор. Из старых счётчиков нельзя восстановить активность.
        expect(screen.queryByText(/Уровень|^не проверен$/)).toBeNull();
        expect(screen.getByText("Статистика занятий пока недоступна.")).toBeVisible();
        expect(screen.queryByRole("slider")).toBeNull();
    });

    it("8.2 без recentSessions и weeklyActivity страница рисует пустые состояния", () => {
        useProgressMock.mockReturnValue(
            result({
                sessionsTotal: 0,
                messagesTotal: 0,
                wordsTotal: 0,
                wordsDueToday: 0,
                streakDays: 0,
            })
        );

        renderWithProviders(<DashboardPage />);

        expect(screen.getByText("Пока нет ни одной сессии")).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Активность за неделю" })).toBeInTheDocument();
        expect(screen.queryByText(/undefined/)).toBeNull();
    });

    it("8.3 ошибка запроса показывает состояние ошибки с повтором, а не скелетон", async () => {
        const user = userEvent.setup();

        useProgressMock.mockReturnValue(result(null, true));
        renderWithProviders(<DashboardPage />);

        expect(screen.getByText("Не удалось загрузить данные")).toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Обновить" }));

        expect(refetchMock).toHaveBeenCalledTimes(1);
    });
});
describe("Обзор занятий", () => {
    const days = Array.from({ length: 30 }, (_, index) => ({
        date: new Date(Date.UTC(2026, 2, index + 1)).toISOString().slice(0, 10),
        messages: index === 1 ? 3 : index === 28 ? 2 : 0,
    }));
    const study = { days, completed: 8, messages: 5, activeDays: 2, resume: null, review: null };
    it("не предлагает продолжить закрытое занятие, показывает точные значения и нули", async () => {
        const user = userEvent.setup();
        useProgressMock.mockReturnValue(
            result({
                level: "A2",
                study,
                recentSessions: [{ ...LEGACY_SESSION, status: "completed" }],
            })
        );
        renderWithProviders(<DashboardPage />);
        expect(screen.getByRole("link", { name: "Начать занятие" })).toHaveAttribute(
            "href",
            "/session/new"
        );
        expect(screen.queryByText("A2")).toBeNull();
        expect(screen.getByText("Завершено")).toBeVisible();
        const week = screen.getByRole("slider");
        expect(week).toHaveAttribute("aria-valuemax", "7");
        expect(week.getAttribute("aria-valuetext")).toContain("сообщений 0");
        week.focus();
        await user.keyboard("{ArrowLeft}");
        expect(week.getAttribute("aria-valuetext")).toContain("сообщений 2");
        await user.click(screen.getByRole("button", { name: "30 дней" }));
        const month = screen.getByRole("slider");
        expect(month).toHaveAttribute("aria-valuemax", "30");
        month.focus();
        await user.keyboard("{Home}{ArrowRight}");
        expect(month.getAttribute("aria-valuetext")).toContain("сообщений 3");
        const column = month.firstElementChild!;
        const bounds = vi
            .spyOn(column, "getBoundingClientRect")
            .mockReturnValue(new DOMRect(16, 0, 10, 100));
        fireEvent.click(month, { clientX: 301 });
        expect(month.getAttribute("aria-valuetext")).toContain("сообщений 2");
        fireEvent.click(month, { clientX: 315 });
        expect(month.getAttribute("aria-valuetext")).toContain("сообщений 0");
        bounds.mockRestore();
    });
    it("продолжает открытую сессию из сводки и ведёт к конкретному слову", () => {
        useProgressMock.mockReturnValue(
            result({
                recentSessions: [{ ...LEGACY_SESSION, id: "last", status: "completed" }],
                study: {
                    ...study,
                    resume: { ...LEGACY_SESSION, status: "active", topic: "Going abroad" },
                    review: { id: "word", term: "abroad" },
                },
            })
        );
        renderWithProviders(<DashboardPage />);
        expect(screen.getByRole("heading", { name: "Going abroad" })).toBeVisible();
        expect(screen.getByRole("link", { name: "Продолжить" })).toHaveAttribute(
            "href",
            "/app/chat/" + LEGACY_SESSION.id
        );
        expect(screen.getByRole("link", { name: "К слову в словаре" })).toHaveAttribute(
            "href",
            "/app/vocabulary?word=word"
        );
    });
});
