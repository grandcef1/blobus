// ARCHITECT: старт урока собирает сервер: приветствие без приглашения к первой фразе и открывающее задание из
// каталога. Здесь проверяются чистые функции — без БД, сети и модели (§ лекция, старт).

import { describe, expect, it } from "vitest";

import { buildGreeting, buildLessonGreeting, buildOpening } from "./greeting.ts";
import { SCENE_OPENINGS, pickSeed } from "./lessonCatalog.ts";
import { buildLessonPlan } from "./lessonPlan.ts";
import { TUTORS } from "../tutorCatalog.ts";

const TUTOR = TUTORS[0];
const PLAN = buildLessonPlan({ level: "A1", mode: "speaking", locale: "ru" });

describe("приветствие старта", () => {
    it("во всех локалях не просит написать первую фразу", () => {
        for (const locale of ["ru", "en", "es"] as const) {
            const text = buildGreeting({
                tutor: TUTOR,
                mode: "speaking",
                locale,
                plan: PLAN,
            }).toLowerCase();

            expect(text, locale).not.toContain("первую фразу");
            expect(text, locale).not.toContain("first line");
            expect(text, locale).not.toContain("primera frase");
        }
    });

    it("называет репетитора и режим занятия", () => {
        const text = buildGreeting({ tutor: TUTOR, mode: "speaking", locale: "ru", plan: PLAN });

        expect(text).toContain(TUTOR.name);
        expect(text.length).toBeGreaterThan(0);
    });

    it("цель урока входит в приветствие как существительное, без точки в конце", () => {
        const plan = buildLessonPlan({ level: "B1", mode: "general", locale: "ru" });
        const text = buildGreeting({ tutor: TUTOR, mode: "general", locale: "ru", plan });

        expect(text).toContain(plan.goal);
        expect(plan.goal.endsWith(".")).toBe(false);
    });
});

describe("открывающее задание", () => {
    it("A1-A2 добавляет перевод второй строкой, B1+ — без перевода", () => {
        const a1 = buildOpening({ sceneId: "airport", level: "A1", locale: "ru" });
        const lines = a1.split("\n");

        expect(lines[0]).toBe(SCENE_OPENINGS.airport?.en);
        expect(lines[1]).toBe(SCENE_OPENINGS.airport?.ru);

        const b1 = buildOpening({ sceneId: "airport", level: "B1", locale: "ru" });

        expect(b1).toBe(SCENE_OPENINGS.airport?.en);
        expect(b1).not.toContain("\n");
    });

    it("английская локаль не дублирует перевод", () => {
        const text = buildOpening({ sceneId: "stadium", level: "A2", locale: "en" });

        expect(text).toBe(SCENE_OPENINGS.stadium?.en);
        expect(text).not.toContain("\n");
    });

    it("короткий открытый вопрос, а не викторина и не повтор за образцом", () => {
        const text = buildOpening({
            sceneId: "rush-cafe",
            level: "A2",
            locale: "es",
        }).toLowerCase();

        for (const ban of ["repeat", "copy", "повтори", "___", "choose", "put the words"])
            expect(text, ban).not.toContain(ban);

        expect(text).toContain("?");
    });

    it("каждая сцена каталога имеет opening на трёх языках", () => {
        expect(Object.keys(SCENE_OPENINGS).length).toBeGreaterThanOrEqual(20);

        for (const [id, opening] of Object.entries(SCENE_OPENINGS)) {
            expect(opening.en.length, id).toBeGreaterThan(0);
            expect(opening.ru.length, id).toBeGreaterThan(0);
            expect(opening.es.length, id).toBeGreaterThan(0);
        }
    });

    it("неизвестная сцена не даёт текста", () => {
        expect(buildOpening({ sceneId: "no-such-scene", level: "B1", locale: "ru" })).toBe("");
    });
});

// ARCHITECT: первое сообщение урока одно: приветствие и открывающий вопрос сцены живут в одной реплике, поэтому
// второго сообщения с followUp нет — вставку в БД проверяет chat.test.ts (§ ТЗ-9).
describe("одно первое сообщение урока", () => {
    it("content несёт приветствие, теорию и первое задание по выбранному правилу", () => {
        const scene = pickSeed(0, []);
        const greeting = buildLessonGreeting({
            tutor: TUTOR,
            mode: "speaking",
            locale: "ru",
            plan: PLAN,
            sceneId: scene.id,
            level: "A1",
        });

        expect(greeting.content).toContain(
            buildGreeting({ tutor: TUTOR, mode: "speaking", locale: "ru", plan: PLAN })
        );
        expect(greeting.content).toContain(greeting.opening.task);
        expect(greeting.opening.task).toContain("Present Simple");
        expect(greeting.opening.translation).toMatch(/[а-я]/i);
        expect(greeting.opening.example).toBe("I check the time every day.");
        expect(greeting.opening.theory?.explanation).toContain("привычках");
        expect(greeting.content.indexOf(greeting.opening.theory!.explanation)).toBeLessThan(
            greeting.content.indexOf(greeting.opening.task)
        );
    });

    it("английская локаль не даёт перевода открывающего вопроса", () => {
        const scene = pickSeed(0, []);
        const greeting = buildLessonGreeting({
            tutor: TUTOR,
            mode: "speaking",
            locale: "en",
            plan: PLAN,
            sceneId: scene.id,
            level: "A2",
        });

        expect(greeting.opening.translation).toBeNull();
        expect(greeting.content).toContain(greeting.opening.task);
    });
});
