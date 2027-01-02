import { describe, expect, it } from "vitest";
import { QuizSchema } from "../../chat/contract.ts";
import { buildExercise, checkExercise } from "./exercise.ts";

describe("practice after a correction", () => {
    it.each([
        ["Yesterday I go to Warsaw", "Yesterday I went to Warsaw", "past_simple", "choice"],
        ["She play tennis", "She plays tennis", "third_person_s", "gap-fill"],
        ["I goes there", "I go there", "third_person_s", "gap-fill"],
        ["My friends is out", "My friends are out", "be_agreement", "gap-fill"],
        ["We need a umbrella", "We need an umbrella", "article", "choice"],
        ["I get never tired", "I never get tired", "word_order", "word-order"],
        ["We dont swim", "We don't swim", "negation_apostrophe", "choice"],
    ])("%s → %s", (quote, suggestion, pattern, type) => {
        const board = { quote, suggestion };
        const first = buildExercise(board, "ru");
        expect(first).toMatchObject({ pattern, quiz: { type } });
        expect(first.hint).toMatch(/[а-я]/i);
        expect(buildExercise(board, "es").hint).not.toEqual(first.hint);
        expect(buildExercise(board, "ru", 0)).toEqual(first);
        const prompts = new Set();
        for (let variant = 0; variant < 3; variant++) {
            const { quiz } = buildExercise(board, "en", variant);
            expect(QuizSchema.safeParse(quiz).success).toBe(true);
            prompts.add(quiz.prompt);
            expect(checkExercise(quiz, "xyz")).toBe(false);
            expect(checkExercise(quiz, "")).toBe(false);
            if (quiz.type === "choice") {
                expect(quiz.options.filter((o) => checkExercise(quiz, o.id))).toHaveLength(1);
                expect(quiz.options.filter((o) => checkExercise(quiz, o.id))[0].id).toBe(
                    quiz.answerId
                );
            } else {
                expect(checkExercise(quiz, "  " + quiz.answer.toUpperCase() + ".  ")).toBe(true);
                if (quiz.type === "word-order") {
                    expect(quiz.words.toSorted()).toEqual(quiz.answer.split(" ").toSorted());
                    expect(checkExercise(quiz, quiz.words.join(" "))).toBe(false);
                } else {
                    expect(quiz.prompt).toContain("Present Simple");
                }
            }
        }
        expect(prompts.size).toBe(3);
    });

    it("uses the verified skill when the old recognizer does not know the verb", () => {
        const board = {
            quote: "Last month I fly home.",
            suggestion: "Last month I flew home.",
            skill: "past_simple",
        };
        expect(buildExercise(board, "en").pattern).toBe("past_simple");
    });

    it.each([
        ["We go to the zoo yesterday", "We went to the zoo yesterday.", "zoo"],
        ["He play football on Sundays.", "He plays football on Sundays", "football"],
        ["She eats never meat", "She never eats meat.", "meat"],
    ])("does not present a copy of %s", (quote, suggestion, word) => {
        const board = { quote, suggestion };
        const first = buildExercise(board, "en");
        const second = buildExercise(board, "en", 1);
        expect(first.quiz).not.toEqual(second.quiz);
        expect(JSON.stringify([first, second])).not.toContain(word);
    });

    it("does not invent a task for a rephrasing, an unknown skill or an unchanged sentence", () => {
        expect(buildExercise({ quote: "I like it", suggestion: "I enjoy it" }, "en")).toBeNull();
        expect(
            buildExercise(
                { quote: "It is hot", suggestion: "It is hot.", skill: "word_order" },
                "en"
            )
        ).toBeNull();
        expect(
            buildExercise({ quote: "We swim", suggestion: "We swam", skill: "constructor" }, "en")
        ).toBeNull();
    });
});
