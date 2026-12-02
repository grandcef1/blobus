// ARCHITECT: дорожная карта ведёт уроки дальше пройденного: правило и слова следующего урока берутся из
// истории ученика и его словаря. Ядро чистое, поэтому проверяется без БД.

import { describe, expect, it } from "vitest";

import { buildRoadmap, ruleCycle } from "./roadmap.ts";

const BASE = { level: "B1", mode: "speaking", locale: "ru" } as const;
const RULES = ruleCycle("ru", "speaking");
const POOL = ["deadline", "improve", "decision", "reliable", "opportunity"];

describe("buildRoadmap", () => {
    it("первый урок повторяет план: правило режима, первые пять слов, тема — следующее правило круга", () => {
        const roadmap = buildRoadmap(BASE);

        expect(roadmap.rule).toBe("Present Simple для привычек и рутины");
        expect(roadmap.targetWords).toEqual(POOL);
        expect(roadmap.nextTopic).toBe(RULES[1]);
    });

    it("следующий урок берёт следующее правило круга", () => {
        const roadmap = buildRoadmap({ ...BASE, pastRules: [RULES[0] as string] });

        expect(roadmap.rule).toBe(RULES[1]);
        expect(roadmap.nextTopic).toBe(RULES[2]);
    });

    it("пройденный круг замыкается: после последнего правила идёт первое", () => {
        const roadmap = buildRoadmap({ ...BASE, pastRules: [RULES[2] as string] });

        expect(roadmap.rule).toBe(RULES[0]);
    });

    it("изученные слова в целевые не попадают", () => {
        const roadmap = buildRoadmap({ ...BASE, knownWords: ["deadline", "improve"] });

        expect(roadmap.targetWords).toEqual([
            "decision",
            "reliable",
            "opportunity",
            "insight",
            "budget",
        ]);
    });

    it("слова прошлых уроков не повторяются", () => {
        const roadmap = buildRoadmap({ ...BASE, pastWords: POOL });

        expect(roadmap.targetWords).toEqual(["insight", "budget", "concern", "approach", "handle"]);
    });

    it("исчерпанный пул отдаёт первые пять: урок без слов не бывает", () => {
        const roadmap = buildRoadmap({ ...BASE, knownWords: [...POOL, "insight", "budget"] });

        expect(roadmap.targetWords).toEqual(POOL);
    });

    it("карта детерминирована: те же входы — та же карта", () => {
        const input = { ...BASE, pastRules: [RULES[0] as string], knownWords: ["deadline"] };

        expect(buildRoadmap(input)).toEqual(buildRoadmap(input));
    });
});
