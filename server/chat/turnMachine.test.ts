// ARCHITECT: машина хода — чистые правила «одна задача за раз»: реплика считается ответом по сути по числу слов
// и раскладке, а не по ответу клиента (§16.8). Ядро проверяется без БД.

import { describe, expect, it } from "vitest";

import type { Quiz } from "./contract.ts";
import { GAP_FILL_FUNCTION_WORDS } from "./lessonCatalog.ts";
import {
    MIN_ANSWER_WORDS,
    isMostlyCyrillic,
    isOffTopic,
    judgeQuiz,
    simplifyQuiz,
    wordCount,
} from "./turnMachine.ts";

describe("ответ по сути", () => {
    it("двухсловная реплика закрывает задачу, однословая — нет", () => {
        expect(MIN_ANSWER_WORDS).toBe(2);
        expect(isOffTopic("I cook")).toBe(false);
        expect(isOffTopic("ok")).toBe(true);
    });

    it("кириллица и реплика без слов — не ответ по сути", () => {
        expect(isOffTopic("не понял")).toBe(true);
        expect(isOffTopic("!!!")).toBe(true);
        expect(isMostlyCyrillic("привет")).toBe(true);
    });

    it("слово считается по буквам, а не по знакам препинания", () => {
        expect(wordCount("I cook.")).toBe(2);
        expect(wordCount("!!!")).toBe(0);
    });
});

// ARCHITECT: ТЗ-29 — упрощённый повтор решаем: верный вариант чередуется по счётчику попыток, дистракторы не
// спойлерят чужих слов, а повтор без упрощения раскрывает ответ, а не гоняет тот же вопрос.
describe("упрощённый повтор викторины", () => {
    const GAP: Quiz = { type: "gap-fill", prompt: "Fill in the gap: I ___ home.", answer: "am" };
    const ORDER: Quiz = {
        type: "word-order",
        prompt: "Put the words in the right order.",
        words: ["I", "went", "home"],
        answer: "I went home",
    };
    const CHOICE: Quiz = {
        type: "choice",
        prompt: "Choose the right option",
        options: [
            { id: "a", text: "go" },
            { id: "b", text: "went" },
        ],
        answerId: "b",
    };

    it("позиция верного варианта чередуется по счётчику попыток", () => {
        const first = simplifyQuiz(CHOICE, 0);
        const second = simplifyQuiz(CHOICE, 1);

        if (first?.type !== "choice" || second?.type !== "choice")
            throw new Error("ожидался выбор");

        // Чётный счётчик — верный вариант первый, нечётный — второй: выбор не решается одной кнопкой (§ ТЗ-29).
        expect(first.answerId).toBe("a");
        expect(second.answerId).toBe("b");
        expect(first.options.find((option) => option.id === first.answerId)?.text).toBe("went");
        expect(second.options.find((option) => option.id === second.answerId)?.text).toBe("went");
    });

    it("дистрактор пропуска — другое служебное слово", () => {
        const quiz = simplifyQuiz(GAP, 0);

        if (quiz?.type !== "choice") throw new Error("ожидался выбор");

        const correct = quiz.options.find((option) => option.id === quiz.answerId)?.text ?? "";
        const wrong = quiz.options.find((option) => option.id !== quiz.answerId)?.text ?? "";

        expect(correct).toBe("am");
        expect(GAP_FILL_FUNCTION_WORDS.has(wrong)).toBe(true);
        expect(wrong).not.toBe("am");
    });

    it("дистрактор сборки — то же предложение со сдвигом слов", () => {
        const quiz = simplifyQuiz(ORDER, 0);

        if (quiz?.type !== "choice") throw new Error("ожидался выбор");

        const correct = quiz.options.find((option) => option.id === quiz.answerId)?.text ?? "";
        const wrong = quiz.options.find((option) => option.id !== quiz.answerId)?.text ?? "";

        expect(correct).toBe("I went home");
        expect(wrong).toBe("went home I");
    });

    it("повтор без упрощения раскрывает ответ и закрывает задачу", () => {
        // Сборку из одного слова упростить нечем: сервер раскрывает ответ, а не гоняет тот же вопрос (§ ТЗ-29).
        const single: Quiz = {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["Hi"],
            answer: "Hi",
        };
        const result = judgeQuiz(single, "nope", 0);

        expect(result.simplified).toBeNull();
        expect(result.reveal).toBe("Hi");
        expect(result.done).toBe(true);
    });

    it("верный ответ закрывает задачу, а промах даёт решаемый повтор", () => {
        const wrong = judgeQuiz(ORDER, "nope", 0);

        expect(wrong.done).toBe(false);
        expect(wrong.simplified?.type).toBe("choice");
        expect(judgeQuiz(ORDER, "I went home", 0).done).toBe(true);
    });
});
