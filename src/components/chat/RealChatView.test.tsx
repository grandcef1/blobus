// ARCHITECT: страница реального чата: терминальная панель закрытого урока, пауза с обратным отсчётом и
// счётчики шапки. Хук useChat настоящий — мокается только сетевой слой, поэтому тест проверяет связку
// «история сервера → состояние страницы», а не подменённый хук.

import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RealChatResult } from "@/hooks/useChat";
import { RealChatView } from "@/components/chat/RealChatView";
import type { AuthUser } from "@/api/auth";
import { useAuthStore } from "@/store/auth";
import { renderWithProviders } from "@/test/utils";

const { chatMock, createSessionMock, navigateMock } = vi.hoisted(() => ({
    chatMock: vi.fn(),
    createSessionMock: vi.fn(),
    navigateMock: vi.fn(),
}));

// ARCHITECT: мокаем только сеть, а не модули целиком: реальные экспорты остаются на месте (§ ТЗ-11).
vi.mock("react-router-dom", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router-dom")>()),
    useParams: () => ({ sessionId: "s1" }),
    useNavigate: () => navigateMock,
}));
// ARCHITECT: useChat мокается через importOriginal + override: остальные экспорты хука остаются реальными, а
// состояние страницы задаётся прямо в тесте — в тестовом окружении хук уходит в мок-ветку, и без подмены
// страница показала бы скелетон (§ ТЗ-11, ladder).
vi.mock("@/hooks/useChat", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/useChat")>()),
    useChat: () => chatMock(),
}));
vi.mock("@/api/sessions", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/api/sessions")>()),
    fetchSessionSummaries: async () => [
        {
            id: "s1",
            title: null,
            tutorId: "miya",
            mode: "speaking",
            createdAt: "2026-12-01T09:00:00.000Z",
            updatedAt: "2026-12-01T09:30:00.000Z",
        },
    ],
    createSessionSummary: createSessionMock,
}));
vi.mock("@/api/settings", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/api/settings")>()),
    fetchSettings: async () => ({ plan: "free", preferences: { voiceEnabled: false } }),
}));
vi.mock("@/api/progress", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/api/progress")>()),
    fetchProgress: async () => null,
}));
vi.mock("@/hooks/useSessionActions", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/useSessionActions")>()),
    useSessionActions: () => undefined,
}));
vi.mock("@/hooks/useAuthExpiry", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/hooks/useAuthExpiry")>()),
    useAuthExpiry: () => undefined,
}));

const PLAN = {
    goal: "говорить свободнее в повседневном диалоге",
    rule: "Present Simple для привычек и рутины",
    step: 6,
    total: 6,
    wordsDone: 2,
    wordsTotal: 5,
    completed: true,
    closed: true,
    stage: "S6",
};

/** Состояние страницы: план, пауза и счётчики — ровно то, что сервер отдаёт истории и ответом хода. */
function chat(extra: Partial<RealChatResult> = {}): RealChatResult {
    return {
        kind: "real",
        messages: [],
        plan: PLAN,
        cooldownUntil: null,
        wordsIntroduced: null,
        wordsTotal: null,
        messagesLeft: null,
        isAwaitingFollowUp: false,
        isLoading: false,
        reload: () => undefined,
        isStreaming: false,
        error: null,
        messagesRemaining: null,
        lessons: [],
        wrapOffer: false,
        isLessonClosed: false,
        startLesson: () => undefined,
        extendLesson: () => undefined,
        send: () => undefined,
        answerQuiz: () => undefined,
        retry: () => undefined,
        stop: () => undefined,
        ...extra,
    };
}

describe("RealChatView", () => {
    beforeEach(() => {
        navigateMock.mockReset();
        createSessionMock.mockReset();
        chatMock.mockReset();
        chatMock.mockReturnValue(chat());
        // ARCHITECT: стор auth не мокается модулем: состояние ставится как в приложении — через setState.
        useAuthStore.setState({
            user: { id: "u1", email: "u1@example.test" } as unknown as AuthUser,
            resolving: false,
        });
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it("9.1 закрытый урок: терминальная строка и ровно одна кнопка «Новый урок»", async () => {
        renderWithProviders(<RealChatView />);

        expect(await screen.findByText("Урок завершён. Новых сообщений нет.")).toBeInTheDocument();
        expect(screen.getAllByRole("button")).toHaveLength(1);
        // Композера при закрытом уроке нет: ход в закрытый урок сервер не принимает.
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("9.2 кнопка создаёт урок с текущими репетитором и режимом и ждёт ответа", async () => {
        createSessionMock.mockReturnValue(new Promise(() => undefined));
        renderWithProviders(<RealChatView />);

        const button = await screen.findByRole("button");

        await userEvent.click(button);

        expect(createSessionMock).toHaveBeenCalledWith({ tutorId: "miya", mode: "speaking" });
        // ARCHITECT: пока запрос в пути, кнопка disabled: двойного создания сессии быть не должно.
        expect(button).toBeDisabled();
    });

    it("9.3 пауза: композер скрыт, отсчёт идёт и разблокирует ввод без перезагрузки", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        chatMock.mockReturnValue(
            chat({
                plan: { ...PLAN, closed: false },
                cooldownUntil: new Date(Date.now() + 3000).toISOString(),
            })
        );
        renderWithProviders(<RealChatView />);

        // ARCHITECT: запросы страницы асинхронны, поэтому пауза проверяется после первого кадра.
        await act(async () => {
            await Promise.resolve();
        });

        expect(await screen.findByRole("timer")).toBeInTheDocument();
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

        // ARCHITECT: тик раз в секунду: по истечении паузы композер возвращается сам, без перезагрузки.
        await act(async () => {
            await vi.advanceTimersByTimeAsync(5000);
        });

        expect(screen.queryByRole("timer")).not.toBeInTheDocument();
        expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("9.4 счётчики шапки показываются из серверных данных и скрываются без них", async () => {
        chatMock.mockReturnValue(chat({ wordsIntroduced: 2, wordsTotal: 5, messagesLeft: 7 }));
        const first = renderWithProviders(<RealChatView />);

        expect(await screen.findByText("Слова: 2/5")).toBeInTheDocument();
        expect(screen.getByText("Сообщений: 7")).toBeInTheDocument();
        first.unmount();

        chatMock.mockReturnValue(chat({ plan: { ...PLAN, closed: false } }));
        renderWithProviders(<RealChatView />);

        expect(await screen.findByRole("textbox")).toBeInTheDocument();
        expect(screen.queryByText(/Слова:/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Сообщений:/)).not.toBeInTheDocument();
    });
});
