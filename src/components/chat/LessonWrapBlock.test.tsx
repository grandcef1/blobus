// ARCHITECT: блок итогового хода рисует клиент по данным сервера: слово, значение и статус. Список слов
// появляется только здесь, поэтому тест держит и статусы, и пустое состояние.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LessonWrapBlock } from "@/components/chat/LessonWrapBlock";

describe("LessonWrapBlock", () => {
    it("5.1 показывает слова урока со значением и статусом", () => {
        render(
            <LessonWrapBlock
                words={[
                    { word: "deadline", meaning: "срок", status: "introduced" },
                    { word: "improve", meaning: "улучшать", status: "produced" },
                ]}
            />
        );

        expect(screen.getByText("deadline")).toBeInTheDocument();
        expect(screen.getByText("срок")).toBeInTheDocument();
        expect(screen.getByText("показано")).toBeInTheDocument();
        expect(screen.getByText("improve")).toBeInTheDocument();
        expect(screen.getByText("употреблено")).toBeInTheDocument();
        expect(screen.getByText("Все слова урока уже в словаре")).toBeInTheDocument();
    });

    it("5.2 без слов блока нет: урок ещё идёт", () => {
        const { container } = render(<LessonWrapBlock words={[]} />);

        expect(container.firstChild).toBeNull();
    });

    it("5.3 итоговый блок информационный: заголовок и метрика есть, кнопки нет", () => {
        render(
            <LessonWrapBlock
                words={[
                    { word: "deadline", meaning: "срок", status: "introduced" },
                    { word: "improve", meaning: "улучшать", status: "produced" },
                ]}
                plan={{
                    goal: "Цель",
                    rule: "Правило",
                    step: 4,
                    total: 6,
                    wordsDone: 2,
                    wordsTotal: 2,
                    completed: true,
                    closed: true,
                    stage: "S6",
                }}
            />
        );

        expect(screen.getByText("Урок завершён")).toBeInTheDocument();
        expect(screen.getByText("Введено 2 из 2 · употреблено 1")).toBeInTheDocument();
        // Терминальное действие живёт в панели RealChatView: у блока слов кнопки нет.
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("5.4 тему следующего урока показывает сервер, а не клиент", () => {
        render(
            <LessonWrapBlock
                words={[{ word: "deadline", meaning: "срок", status: "introduced" }]}
                plan={{
                    goal: "Цель",
                    rule: "Правило",
                    step: 6,
                    total: 6,
                    wordsDone: 1,
                    wordsTotal: 1,
                    completed: true,
                    closed: true,
                    stage: "S6",
                    nextTopic: "Past Simple для рассказа о прошлом",
                }}
            />
        );

        expect(
            screen.getByText("Следующий урок: Past Simple для рассказа о прошлом.")
        ).toBeInTheDocument();
    });

    it("5.5 без темы строки о следующем уроке нет", () => {
        render(
            <LessonWrapBlock
                words={[{ word: "deadline", meaning: "срок", status: "introduced" }]}
                plan={{
                    goal: "Цель",
                    rule: "Правило",
                    step: 6,
                    total: 6,
                    wordsDone: 1,
                    wordsTotal: 1,
                    completed: true,
                    closed: true,
                    stage: "S6",
                }}
            />
        );

        expect(screen.queryByText(/Следующий урок/)).not.toBeInTheDocument();
    });

    it("5.6 подпись карточки — предложение, без uppercase", () => {
        render(
            <LessonWrapBlock
                words={[{ word: "deadline", meaning: "срок", status: "introduced" }]}
            />
        );

        // ARCHITECT: подписи карточек перестали быть прописными и цветными — их роль несёт типографика.
        expect(screen.getByText("Урок завершён").className).not.toContain("uppercase");
    });
});
