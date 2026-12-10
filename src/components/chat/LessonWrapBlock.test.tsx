// ARCHITECT: итоговая карточка рисует сводку урока по данным сервера: все введённые слова и честные счётчики.
// Блока частых ошибок и счётчика ходов в сводке нет (ТЗ-23) — тест держит разделы, пустое состояние и то, что
// карточка остаётся информационной.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LessonWrapBlock } from "@/components/chat/LessonWrapBlock";
import type { StageWrapSummary } from "@/lib/lesson-stage/contract";

const SUMMARY: StageWrapSummary = {
    topErrors: [
        { rule: "go → went", count: 2 },
        { rule: "Present Simple для привычек", count: 1 },
    ],
    // ARCHITECT: сервер кладёт в producedWords все введённые слова: 3 из 3, а не только употреблённое.
    producedWords: [
        { word: "improve", meaning: "улучшать" },
        { word: "habit", meaning: "привычка" },
        { word: "routine", meaning: "распорядок" },
    ],
    introduced: 3,
    produced: 1,
    turns: 6,
};

const EMPTY: StageWrapSummary = {
    topErrors: [],
    producedWords: [],
    introduced: 0,
    produced: 0,
    turns: 0,
};

const PLAN = {
    goal: "Цель",
    rule: "Правило",
    step: 4,
    total: 6,
    wordsDone: 2,
    wordsTotal: 2,
    completed: true,
    closed: true,
    stage: "S6",
};

describe("LessonWrapBlock", () => {
    it("5.1 показывает сводку: все введённые слова и честные счётчики", () => {
        render(<LessonWrapBlock summary={SUMMARY} />);

        expect(screen.getByText("Урок завершён")).toBeInTheDocument();
        // ARCHITECT: в списке все введённые слова, а не только употреблённое (ТЗ-23).
        expect(screen.getByText("Новые слова")).toBeInTheDocument();
        expect(screen.getByText("improve")).toBeInTheDocument();
        expect(screen.getByText("улучшать")).toBeInTheDocument();
        expect(screen.getByText("habit")).toBeInTheDocument();
        expect(screen.getByText("привычка")).toBeInTheDocument();
        expect(screen.getByText("routine")).toBeInTheDocument();
        expect(screen.getByText("распорядок")).toBeInTheDocument();
        // Счётчик ходов из сводки убран: остались введённые и употреблённые.
        expect(screen.getByText("Введено 3 · употреблено 1")).toBeInTheDocument();
        // ARCHITECT: блока частых ошибок в итоге больше нет (ТЗ-23).
        expect(screen.queryByText("Частые ошибки")).not.toBeInTheDocument();
        expect(screen.queryByText("go → went")).not.toBeInTheDocument();
        // ARCHITECT: статусов слов в итоге нет — их место заняла сводка (§ ТЗ-18).
        expect(screen.queryByText("не показано")).not.toBeInTheDocument();
        expect(screen.queryByText("показано")).not.toBeInTheDocument();
    });

    it("5.2 пустая сводка показывает тихие строки вместо списков", () => {
        render(<LessonWrapBlock summary={EMPTY} />);

        expect(screen.getByText("Слова пока не введены")).toBeInTheDocument();
        expect(screen.getByText("Введено 0 · употреблено 0")).toBeInTheDocument();
        expect(screen.queryByText("Частые ошибки")).not.toBeInTheDocument();
    });

    it("5.3 итоговый блок информационный: заголовок и счётчики есть, кнопки нет", () => {
        render(<LessonWrapBlock summary={SUMMARY} plan={PLAN} />);

        expect(screen.getByText("Урок завершён")).toBeInTheDocument();
        expect(screen.getByText("Введено 3 · употреблено 1")).toBeInTheDocument();
        // Терминальное действие живёт в панели LessonStage: у сводки кнопки нет.
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("5.4 тему следующего урока показывает сервер, а не клиент", () => {
        render(
            <LessonWrapBlock
                summary={SUMMARY}
                plan={{ ...PLAN, nextTopic: "Past Simple для рассказа о прошлом" }}
            />
        );

        expect(
            screen.getByText("Следующий урок: Past Simple для рассказа о прошлом.")
        ).toBeInTheDocument();
    });

    it("5.5 без темы строки о следующем уроке нет", () => {
        render(<LessonWrapBlock summary={SUMMARY} plan={PLAN} />);

        expect(screen.queryByText(/Следующий урок/)).not.toBeInTheDocument();
    });

    it("5.6 подпись карточки — предложение, без uppercase", () => {
        render(<LessonWrapBlock summary={SUMMARY} />);

        // ARCHITECT: подписи карточек перестали быть прописными и цветными — их роль несёт типографика.
        expect(screen.getByText("Урок завершён").className).not.toContain("uppercase");
    });
});
