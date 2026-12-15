import { describe, expect, it } from "vitest";
import { ERROR_PATTERN_BANK, WORD_QUIZ_BANK } from "./lessonCatalog.ts";
import type { Quiz } from "./contract.ts";
import { withQuizTranslation } from "./quizTranslation.ts";

describe("withQuizTranslation", () => {
    it.each(["ru", "es"] as const)("переводит каждое задание банка паттернов на %s", (locale) => {
        for (const bank of Object.values(ERROR_PATTERN_BANK)) {
            for (const quiz of bank) {
                const translated = withQuizTranslation(quiz, locale);
                expect(translated?.translation, quiz.prompt).toBeTruthy();
                expect(translated?.translation).not.toContain("Put the words");
                expect({ ...translated, translation: undefined }).toEqual({
                    ...quiz,
                    translation: undefined,
                });
            }
        }
    });

    it.each(["ru", "es"] as const)("переводит все предложения словарного банка на %s", (locale) => {
        for (const sentences of Object.values(WORD_QUIZ_BANK)) {
            for (const sentence of sentences) {
                const quiz: Quiz = {
                    type: "word-order",
                    prompt: "Put the words in the right order.",
                    words: sentence.split(" "),
                    answer: sentence,
                };
                const translated = withQuizTranslation(quiz, locale);
                expect(translated?.translation, sentence).toBeTruthy();
                expect(translated?.translation).not.toContain(sentence);
                expect(translated?.translation).not.toMatch(/Расставьте|Ordena/);
            }
        }
    });

    it("сохраняет пропуски и не показывает английский ответ", () => {
        const quiz: Quiz = {
            type: "gap-fill",
            prompt: "Fill in the gap: She ___ TV last night.",
            answer: "watched",
        };
        expect(withQuizTranslation(quiz, "ru")?.translation).toBe(
            "Она ___ телевизор вчера вечером."
        );
        expect(withQuizTranslation(quiz, "es")?.translation).toBe("Ella ___ la televisión anoche.");
    });

    it.each(["ru", "es"] as const)(
        "переводит словарные choice с пропущенным словом на %s",
        (locale) => {
            for (const [term, sentences] of Object.entries(WORD_QUIZ_BANK)) {
                for (const sentence of sentences) {
                    const gap = sentence.replace(new RegExp(term, "i"), "___");
                    const quiz: Quiz = {
                        type: "choice",
                        prompt: `Choose the right option: ${gap}`,
                        options: [
                            { id: "a", text: term },
                            { id: "b", text: "other" },
                        ],
                        answerId: "a",
                    };
                    expect(withQuizTranslation(quiz, locale)?.translation, sentence).toBeTruthy();
                }
            }
        }
    );

    it("сохраняет существующий перевод, неизвестную фразу и английский режим", () => {
        const quiz: Quiz = { type: "gap-fill", prompt: "An unknown phrase ___", answer: "test" };
        expect(withQuizTranslation(null, "ru")).toBeNull();
        expect(withQuizTranslation(quiz, "en")).toBe(quiz);
        expect(withQuizTranslation(quiz, "ru")).toBe(quiz);
        const translated = { ...quiz, translation: "Точный перевод" };
        expect(withQuizTranslation(translated, "es")).toBe(translated);
    });
});
