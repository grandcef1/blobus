// ARCHITECT: РґРѕСЂРѕР¶РЅР°СЏ РєР°СЂС‚Р° РІРµРґС‘С‚ СѓСЂРѕРєРё РїРѕ РѕСЃРІРѕРµРЅРЅРѕСЃС‚Рё: РЅРµРѕСЃРІРѕРµРЅРЅРѕРµ РїСЂР°РІРёР»Рѕ РїРѕРІС‚РѕСЂСЏРµС‚СЃСЏ, РѕСЃРІРѕРµРЅРЅРѕРµ СѓСЃС‚СѓРїР°РµС‚
// СЃР»РµРґСѓСЋС‰РµРјСѓ РЅРµРѕСЃРІРѕРµРЅРЅРѕРјСѓ, СЃР»Р°Р±С‹Рµ РїР°С‚С‚РµСЂРЅС‹ РїРµСЂРµС…РѕРґСЏС‚ РІ РЅРѕРІС‹Р№ СѓСЂРѕРє. РЇРґСЂРѕ С‡РёСЃС‚РѕРµ, РїРѕСЌС‚РѕРјСѓ РїСЂРѕРІРµСЂСЏРµС‚СЃСЏ Р±РµР· Р‘Р”.

import { describe, expect, it } from "vitest";

import { buildRoadmap, ruleCycle } from "./roadmap.ts";
import type { RoadmapLesson } from "./roadmap.ts";

const BASE = { level: "B1", mode: "speaking", locale: "ru" } as const;
const RULES = ruleCycle("ru", "speaking");
const POOL = ["deadline", "improve", "decision", "reliable", "opportunity"];

function lesson(
    rule: string,
    mastered: boolean,
    extra: Partial<RoadmapLesson> = {}
): RoadmapLesson {
    return { rule, mastered, weakPatterns: [], words: [], ...extra };
}

describe("buildRoadmap", () => {
    it("РїСѓСЃС‚Р°СЏ РёСЃС‚РѕСЂРёСЏ: РїРµСЂРІРѕРµ РїСЂР°РІРёР»Рѕ РєСЂСѓРіР°, РїРµСЂРІС‹Рµ РїСЏС‚СЊ СЃР»РѕРІ, С‚РµРјР° вЂ” СЃР»РµРґСѓСЋС‰РµРµ РїСЂР°РІРёР»Рѕ", () => {
        const roadmap = buildRoadmap(BASE);

        expect(roadmap.rule).toBe(RULES[0]);
        expect(roadmap.targetWords).toEqual(POOL);
        expect(roadmap.nextTopic).toBe(RULES[0]);
        expect(roadmap.weakPatterns).toEqual([]);
    });

    it("РЅРµРѕСЃРІРѕРµРЅРЅРѕРµ РїСЂР°РІРёР»Рѕ Р·Р°РєСЂС‹С‚РѕРіРѕ СѓСЂРѕРєР° РїРѕРІС‚РѕСЂСЏРµС‚СЃСЏ", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(RULES[1] as string, false)] });

        expect(roadmap.rule).toBe(RULES[1]);
    });

    it("РѕСЃРІРѕРµРЅРЅРѕРµ РїСЂР°РІРёР»Рѕ СѓСЃС‚СѓРїР°РµС‚ СЃР»РµРґСѓСЋС‰РµРјСѓ РЅРµРѕСЃРІРѕРµРЅРЅРѕРјСѓ", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(RULES[0] as string, true)] });

        expect(roadmap.rule).toBe(RULES[1]);
    });

    it("РѕСЃРІРѕРµРЅРЅС‹Р№ РєСЂСѓРі РѕС‚РґР°С‘С‚ СЃР°РјРѕРµ СЃР»Р°Р±РѕРµ РїСЂР°РІРёР»Рѕ", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[0] as string, true),
                lesson(RULES[1] as string, true),
                lesson(RULES[2] as string, true, { weakPatterns: ["Present Simple"] }),
            ],
        });

        expect(roadmap.rule).toBe(RULES[2]);
    });

    it("РїСЂРё СЂР°РІРЅРѕР№ СЃР»Р°Р±РѕСЃС‚Рё Р±РµСЂС‘С‚СЃСЏ РЅР°РёРјРµРЅРµРµ РЅРµРґР°РІРЅРѕ РёСЃРїРѕР»СЊР·РѕРІР°РЅРЅРѕРµ РїСЂР°РІРёР»Рѕ", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[2] as string, true),
                lesson(RULES[1] as string, true),
                lesson(RULES[0] as string, true),
            ],
        });

        expect(roadmap.rule).toBe(RULES[0]);
    });

    it("РїСЂРё Р·Р°РєСЂРµРїР»РµРЅРёРё СЃР»РѕРІР° Р±РµСЂСѓС‚СЃСЏ РёР· РІРёРґРµРЅРЅС‹С…, РЅРѕ РЅРµ СѓРїРѕС‚СЂРµР±Р»С‘РЅРЅС‹С…", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[0] as string, false, {
                    words: [
                        { word: "deadline", status: "produced" },
                        { word: "improve", status: "introduced" },
                        { word: "decision", status: "recognized" },
                    ],
                }),
            ],
        });

        expect(roadmap.rule).toBe(RULES[0]);
        expect(roadmap.targetWords.slice(0, 2)).toEqual(["improve", "decision"]);
        expect(roadmap.targetWords).toHaveLength(5);
    });

    it("РёР·СѓС‡РµРЅРЅС‹Рµ СЃР»РѕРІР° Рё СЃР»РѕРІР° РїСЂРѕС€Р»С‹С… СѓСЂРѕРєРѕРІ РІ С†РµР»РµРІС‹Рµ РЅРµ РїРѕРїР°РґР°СЋС‚", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[0] as string, true, {
                    words: [{ word: "deadline", status: "produced" }],
                }),
            ],
            knownWords: ["improve"],
        });

        expect(roadmap.targetWords).not.toContain("deadline");
        expect(roadmap.targetWords).not.toContain("improve");
        expect(roadmap.targetWords).toHaveLength(5);
    });

    it("СЃР»Р°Р±С‹Рµ РїР°С‚С‚РµСЂРЅС‹ РїРѕСЃР»РµРґРЅРёС… СѓСЂРѕРєРѕРІ РїРµСЂРµС…РѕРґСЏС‚ РІ РЅРѕРІС‹Р№ СѓСЂРѕРє", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[0] as string, true, {
                    weakPatterns: ["Present Simple", "Р°СЂС‚РёРєР»Рё"],
                }),
                lesson(RULES[0] as string, true, {
                    weakPatterns: ["Р°СЂС‚РёРєР»Рё", "РїРѕСЂСЏРґРѕРє СЃР»РѕРІ"],
                }),
            ],
        });

        expect(roadmap.weakPatterns).toEqual([
            "Present Simple",
            "Р°СЂС‚РёРєР»Рё",
            "РїРѕСЂСЏРґРѕРє СЃР»РѕРІ",
        ]);
    });

    it("С‡СѓР¶РѕРµ РїСЂР°РІРёР»Рѕ РёСЃС‚РѕСЂРёРё РЅРµ Р»РѕРјР°РµС‚ РєР°СЂС‚Сѓ", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [lesson("РЎС‚Р°СЂРѕРµ РїСЂР°РІРёР»Рѕ", true)],
        });

        expect(roadmap.rule).toBe(RULES[0]);
    });

    it("РєР°СЂС‚Р° РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅР°: С‚Р° Р¶Рµ РёСЃС‚РѕСЂРёСЏ РґР°С‘С‚ С‚Сѓ Р¶Рµ РєР°СЂС‚Сѓ", () => {
        const input = { ...BASE, pastLessons: [lesson(RULES[0] as string, false)] };
        expect(buildRoadmap(input)).toEqual(buildRoadmap(input));
    });

    it("тема следующего урока повторяет правило, пока оно не освоено", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(RULES[0] as string, false)] });

        expect(roadmap.rule).toBe(RULES[0]);
        expect(roadmap.nextTopic).toBe(RULES[0]);
    });

    it("тема следующего урока уходит вперёд после освоения правила", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(RULES[0] as string, true)] });

        expect(roadmap.rule).toBe(RULES[1]);
        expect(roadmap.nextTopic).toBe(RULES[1]);
    });

    it("освоенный круг обещает самое слабое правило и в теме следующего урока", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(RULES[0] as string, true),
                lesson(RULES[1] as string, true),
                lesson(RULES[2] as string, true, { weakPatterns: ["Present Simple"] }),
            ],
        });

        expect(roadmap.rule).toBe(RULES[2]);
        expect(roadmap.nextTopic).toBe(RULES[2]);
    });
});
