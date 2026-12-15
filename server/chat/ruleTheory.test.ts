import { describe, expect, it } from "vitest";
import { ruleTheory, rulePractice } from "./ruleTheory.ts";
import { lessonActivity } from "./lessonActivities.ts";
import { buildLessonPlan } from "./lessonPlan.ts";
import { buildLessonState, turnDirectives } from "./lessonState.ts";

describe("теория и практика выбранного правила", () => {
    it.each([
        ["Passive voice in Present Simple and Past Simple", "past participle"],
        ["Voz pasiva con verbos modales", "modal + be"],
        ["First and second conditional", "would"],
        ["Третье условное предложение", "would have"],
        ["Mixed conditionals", "had"],
        ["Артикли a, an, the в простом тексте", "a ticket"],
        ["Verbo modal can en negación e interrogación", "Can + subject"],
        ["Модальные глаголы must и have to", "must + base"],
        ["Verb to be", "I am"],
        ["Questions and negatives in Past Simple", "didn't"],
    ])("выбирает нужную структуру для %s", (rule, fragment) => {
        expect(ruleTheory(rule, "ru")?.formula).toContain(fragment);
        expect(rulePractice(rule, "en", 1, "get your boarding pass")?.task).not.toMatch(/[а-я]/i);
    });
    it.each(["ru", "en", "es"] as const)(
        "Present Perfect: %s объяснение перед практикой",
        (locale) => {
            const theory = ruleTheory("Present Perfect with just, already, yet", locale)!;
            expect(theory.explanation).toMatch(/just/i);
            expect(theory.formula).toContain("past participle");
            expect(theory.examples).toContain("Have you eaten yet?");
            const frames = Array.from(
                { length: 4 },
                (_, n) =>
                    rulePractice("Present Perfect", locale, n + 1, "get your boarding pass")!.task
            );
            expect(frames[0]).toContain("I have just ___");
            expect(frames[1]).toContain("She has already ___");
            expect(frames[2]).toContain("Have you ___ yet?");
            expect(frames[3]).toContain("I haven't ___ yet.");
        }
    );

    it("не подменяет Perfect Continuous простым Perfect", () => {
        expect(rulePractice("Present Perfect", "en", 0, "get your boarding pass")?.task).toContain(
            "I have just ___"
        );
        expect(
            rulePractice("Present Perfect с just, already, yet", "en", 1, "get your boarding pass")
                ?.task
        ).not.toMatch(/[а-я]/i);
        expect(ruleTheory("Present Perfect Continuous", "ru")?.formula).toContain("been");
        expect(ruleTheory("Past Simple vs Present Perfect", "en")?.examples[0]).toContain(
            "yesterday"
        );
        expect(ruleTheory("unknown topic", "ru")).toBeNull();
    });

    it("реальный план меняет задания двигателя, сохраняя эпизод и локаль", () => {
        const plan = {
            ...buildLessonPlan({ level: "B1", mode: "grammar", locale: "ru" }),
            rule: "Present Perfect with just, already, yet",
        };
        const state = buildLessonState({
            level: "B1",
            mode: "grammar",
            locale: "ru",
            plan,
            turnsLeft: 18,
        });
        const task = turnDirectives(
            { ...state, opening: "I have just ___." },
            18,
            undefined,
            plan.rule
        );
        expect(task.frame).toContain("Present Perfect");
        expect(task.frame).toContain("She has already ___");
        expect(task.frameTranslation).toMatch(/[а-я]/i);
        expect(task.example).toBe("She has already left.");
        const airport = lessonActivity({
            rule: plan.rule,
            seed: "airport",
            seedPosition: 0,
            mode: "grammar",
            level: "B1",
            locale: "es",
            turnIndex: 2,
            patterns: [],
            shownWords: [],
        });
        expect(airport.frame).toContain("get your boarding pass");
        expect(airport.frameTranslation).toContain("conseguir tu tarjeta de embarque");
    });
});
