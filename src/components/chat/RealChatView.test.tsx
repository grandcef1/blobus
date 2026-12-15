// ARCHITECT: страница реального чата: терминальная панель закрытого урока, пауза с обратным отсчётом и
// счётчики шапки. Хук useChat настоящий — мокается только сетевой слой, поэтому тест проверяет связку
// «история сервера → состояние страницы», а не подменённый хук.

import { useState } from "react";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RealChatResult } from "@/hooks/useChat";
import { RealChatView } from "@/components/chat/RealChatView";
import type { AuthUser } from "@/api/auth";
import { useAuthStore } from "@/store/auth";
import { renderWithProviders } from "@/test/utils";

const { chatMock, createSessionMock, navigateMock, changeTutorMock } = vi.hoisted(() => ({
    chatMock: vi.fn(),
    createSessionMock: vi.fn(),
    navigateMock: vi.fn(),
    changeTutorMock: vi.fn(),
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
    // ARCHITECT: страница берёт из действий только смену репетитора: остальные ветки моку не нужны.
    useSessionActions: () => ({
        rename: vi.fn(),
        changeTutor: changeTutorMock,
        reset: vi.fn(),
        remove: vi.fn(),
    }),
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
        // ARCHITECT: сцена и реплика — новые поля контракта: стартовый кадр строит хук, а реплику даёт история.
        stage: null,
        pendingMessageId: null,
        tutorLine: "Привет",
        tutorTask: null,
        tutorTaskTranslation: null,
        cooldownUntil: null,
        wordsIntroduced: null,
        wordsTotal: null,
        wordsProduced: null,
        turnsLeft: null,
        quotaResetNotice: false,
        lessonQuota: null,
        messagesLeft: null,
        isAwaitingFollowUp: false,
        isLoading: false,
        reload: () => undefined,
        isStreaming: false,
        error: null,
        messagesRemaining: null,
        lessons: [],
        wrapOffer: false,
        // ARCHITECT: фикстура повторяет PLAN: закрытый урок — панель финала, а не композер.
        isLessonClosed: true,
        startLesson: () => undefined,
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

    it("9.1 закрытый урок: строка мягкого финала и действия конца урока без композера", async () => {
        renderWithProviders(<RealChatView />);

        expect(await screen.findByText("Урок завершён. Продолжим завтра")).toBeInTheDocument();
        // ARCHITECT: финал показывает ровно два действия-кнопки — новый урок и тихую смену репетитора;
        // «Закрепить» убрано, а переход к словам — ссылка, а не кнопка (ТЗ-23).
        expect(screen.getAllByRole("button")).toHaveLength(2);
        expect(screen.getByRole("button", { name: "Новый урок" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Сменить репетитора" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Закрепить" })).not.toBeInTheDocument();
        expect(screen.getByRole("link", { name: "К словам" })).toHaveAttribute(
            "href",
            "/app/vocabulary"
        );
        // Композера при закрытом уроке нет: ход в закрытый урок сервер не принимает.
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("9.2 кнопка запускает урок и ждёт смены плана", async () => {
        const startLesson = vi.fn();
        const initial = chat({ startLesson });
        const relieved = chat({ startLesson, plan: { ...PLAN, step: 5 } });
        let relieve: () => void = () => undefined;

        // ARCHITECT: смена ответа хука — это новое состояние страницы: план приходит объектом, ссылка меняется.
        function Harness() {
            const [isRelieved, setIsRelieved] = useState(false);
            relieve = () => setIsRelieved(true);
            chatMock.mockReturnValue(isRelieved ? relieved : initial);

            return <RealChatView />;
        }

        renderWithProviders(<Harness />);

        const button = await screen.findByRole("button", { name: "Новый урок" });

        await userEvent.click(button);

        expect(startLesson).toHaveBeenCalledTimes(1);
        // ARCHITECT: до смены плана кнопка disabled: второго урока поверх идущего запроса быть не должно.
        expect(button).toBeDisabled();

        await act(async () => relieve());

        await waitFor(() =>
            expect(screen.getByRole("button", { name: "Новый урок" })).toBeEnabled()
        );
    });

    it("9.2.1 достигнутая цель: мягкий финал без продления и «Новый урок» без композера", async () => {
        const startLesson = vi.fn();
        const initial = chat({
            plan: { ...PLAN, closed: false, step: 5 },
            wrapOffer: true,
            isLessonClosed: false,
            startLesson,
        });
        const relieved = chat({
            plan: { ...PLAN, closed: false, step: 4 },
            wrapOffer: true,
            isLessonClosed: false,
            startLesson,
        });
        let relieve: () => void = () => undefined;

        function Harness() {
            const [isRelieved, setIsRelieved] = useState(false);
            relieve = () => setIsRelieved(true);
            chatMock.mockReturnValue(isRelieved ? relieved : initial);

            return <RealChatView />;
        }

        renderWithProviders(<Harness />);

        // ARCHITECT: цель достигнута — тот же мягкий финал, что у закрытого урока: продления больше нет (ТЗ-23).
        expect(await screen.findByText("Урок завершён. Продолжим завтра")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Закрепить" })).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
        expect(screen.getByRole("link", { name: "К словам" })).toBeInTheDocument();

        const newLesson = screen.getByRole("button", { name: "Новый урок" });

        await userEvent.click(newLesson);

        expect(startLesson).toHaveBeenCalledTimes(1);
        expect(newLesson).toBeDisabled();
        // ARCHITECT: кнопки финала блокируются до смены плана — второго урока поверх запроса быть не должно.
        expect(screen.getByRole("button", { name: "Сменить репетитора" })).toBeEnabled();

        // ARCHITECT: новый объект плана снимает блокировку: ответ урока и история обновляют состояние.
        await act(async () => relieve());

        await waitFor(() =>
            expect(screen.getByRole("button", { name: "Новый урок" })).toBeEnabled()
        );
    });

    it("9.2.2 квота урока видна и в терминальном состоянии", async () => {
        chatMock.mockReturnValue(chat({ lessonQuota: "daily" }));
        renderWithProviders(<RealChatView />);

        // ARCHITECT: квота объясняет, почему «Новый урок» может не сработать, поэтому строка не прячется за
        // терминальным состоянием (ТЗ-23).
        expect(
            await screen.findByText("На Free доступен один урок в день. Следующий урок — завтра.")
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Новый урок" })).toBeInTheDocument();
    });

    it("9.3 пауза: композер скрыт, отсчёт идёт и разблокирует ввод без перезагрузки", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        chatMock.mockReturnValue(
            chat({
                plan: { ...PLAN, closed: false },
                isLessonClosed: false,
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

    it("9.4 счётчики из серверных данных показываются сценой, а старая шапка их больше не рисует", async () => {
        chatMock.mockReturnValue(
            chat({
                plan: { ...PLAN, closed: false },
                isLessonClosed: false,
                messagesLeft: 7,
                stage: {
                    tutorEvent: "task",
                    expects: "text",
                    progress: {
                        goal: "говорить свободнее",
                        rule: "Present Simple",
                        completion: 0.4,
                        wordsLearned: 2,
                        messagesLeft: 7,
                    },
                    cards: [],
                    annotation: null,
                },
            })
        );
        renderWithProviders(<RealChatView />);

        // ARCHITECT: полоса сцены — три блока: кто ведёт, цель с правилом и остаток сообщений; счётчиков слов
        // и ходов в ней больше нет (§ ТЗ-8).
        expect(await screen.findByText("Сообщений осталось на сегодня:")).toBeInTheDocument();
        expect(screen.getByText("7")).toBeInTheDocument();
        expect(screen.queryByText(/Употреблено/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Показано/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Ходов в уроке/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Сообщений сегодня/)).not.toBeInTheDocument();
    });
});
