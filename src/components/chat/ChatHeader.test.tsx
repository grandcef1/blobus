// ARCHITECT: счётчики шапки серверные: тест держит тихий рендер, скрытие без данных и режим просмотра —
// мок-чат и лендинг не должны получить счётчики урока.

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChatHeader } from "@/components/chat/ChatHeader";
import { renderWithProviders } from "@/test/utils";
import type { EnhancedChatSession } from "@/types/session";

const SESSION: EnhancedChatSession = {
    id: "s1",
    userId: "u1",
    title: "Мия",
    createdAt: 0,
    repetitorId: "miya",
    learningMode: "speaking",
    progress: { completedLessons: 0, totalLessons: 0, wordsLearned: 0, streakDays: 0 },
    lastActivityAt: 0,
    messages: [],
};

describe("ChatHeader", () => {
    it("7.1 показывает счётчики урока тихим рендером", () => {
        const { container } = renderWithProviders(
            <ChatHeader
                session={SESSION}
                wordsIntroduced={2}
                wordsTotal={5}
                wordsProduced={1}
                turnsLeft={4}
                messagesLeft={7}
            />
        );

        expect(screen.getByText("Показано 2 из 5")).toBeInTheDocument();
        expect(screen.getByText("Употреблено 1")).toBeInTheDocument();
        expect(screen.getByText("Ходов в уроке: 4")).toBeInTheDocument();
        expect(screen.getByText("Сообщений сегодня: 7")).toBeInTheDocument();

        // ARCHITECT: числа моноширинные и приглушённые, а ниже sm счётчики скрыты — как бейдж прогресса.
        const words = screen.getByText("Показано 2 из 5");

        expect(words.className).toContain("tabular-nums");
        expect(words.className).toContain("text-[#f0f0f5]/40");
        expect(words.parentElement?.className).toContain("hidden");
        expect(words.parentElement?.className).toContain("sm:flex");
        expect(container.textContent).toContain("Мия");
    });

    it("7.2 без данных счётчиков нет", () => {
        renderWithProviders(<ChatHeader session={SESSION} />);

        expect(screen.queryByText(/Показано/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Употреблено/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Ходов в уроке/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Сообщений сегодня/)).not.toBeInTheDocument();
    });

    it("7.3 в режиме просмотра счётчики не показываются", () => {
        renderWithProviders(
            <ChatHeader
                session={SESSION}
                readOnly
                wordsIntroduced={1}
                wordsTotal={5}
                wordsProduced={1}
                turnsLeft={2}
                messagesLeft={3}
            />
        );

        expect(screen.queryByText(/Показано/)).not.toBeInTheDocument();
    });
});
