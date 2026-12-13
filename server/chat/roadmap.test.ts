// ARCHITECT: дорожная карта ведёт уроки по освоенности и по треку тем: неосвоенная тема повторяется, освоенная
// уступает следующей неосвоенной, а слабые паттерны переходят в новый урок. Ядро чистое, поэтому проверяется
// без БД.

import { describe, expect, it } from "vitest";

import { LESSON_MODES } from "./lessonPlan.ts";
import { TOPIC_CATALOG, buildRoadmap, nextTopicAfter, trackFor } from "./roadmap.ts";
import type { RoadmapLesson } from "./roadmap.ts";

const BASE = { level: "B1", mode: "speaking", locale: "ru" } as const;
const TRACK = trackFor("ru", "B1", "speaking");
const POOL = ["deadline", "improve", "decision", "reliable", "opportunity"];
const BANDS = ["basic", "middle", "advanced"] as const;
const LOCALES = ["ru", "en", "es"] as const;

function lesson(
    rule: string,
    mastered: boolean,
    extra: Partial<RoadmapLesson> = {}
): RoadmapLesson {
    return { rule, mastered, weakPatterns: [], words: [], ...extra };
}

describe("buildRoadmap", () => {
    it("пустая история: первая тема трека, первые пять слов, следующая тема вперёд", () => {
        const roadmap = buildRoadmap(BASE);

        expect(roadmap.rule).toBe(TRACK[0]);
        expect(roadmap.targetWords).toEqual(POOL);
        expect(roadmap.nextTopic).toBe(TRACK[1]);
        expect(roadmap.weakPatterns).toEqual([]);
    });

    it("неосвоенная тема закрытого урока повторяется", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(TRACK[1], false)] });

        expect(roadmap.rule).toBe(TRACK[1]);
    });

    it("освоенная тема уступает следующей неосвоенной", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(TRACK[0], true)] });

        expect(roadmap.rule).toBe(TRACK[1]);
    });

    it("исчерпанный трек отдаёт самое слабое правило", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [...TRACK]
                .reverse()
                .map((topic) =>
                    lesson(
                        topic,
                        true,
                        topic === TRACK[2] ? { weakPatterns: ["Present Simple"] } : {}
                    )
                ),
        });

        expect(roadmap.rule).toBe(TRACK[2]);
    });

    it("при равной слабости берётся наименее недавно использованное правило", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [...TRACK].reverse().map((topic) => lesson(topic, true)),
        });

        expect(roadmap.rule).toBe(TRACK[0]);
    });

    it("неосвоенная тема повторяется не больше раза подряд: A, A, B", () => {
        const seen: string[] = [];
        let past: RoadmapLesson[] = [];

        for (let step = 0; step < 3; step += 1) {
            const roadmap = buildRoadmap({ ...BASE, pastLessons: past });

            seen.push(roadmap.rule);
            past = [lesson(roadmap.rule, false), ...past];
        }

        expect(seen).toEqual([TRACK[0], TRACK[0], TRACK[1]]);
    });

    it("тема следующего урока не равна текущему правилу", () => {
        for (const mastered of [false, true]) {
            const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(TRACK[0], mastered)] });

            expect(roadmap.nextTopic).not.toBe(roadmap.rule);
        }
    });
});
describe("buildRoadmap: слова и паттерны", () => {
    it("при закреплении слова берутся из виденных, но не употреблённых", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(TRACK[0], false, {
                    words: [
                        { word: "deadline", status: "produced" },
                        { word: "improve", status: "introduced" },
                        { word: "decision", status: "recognized" },
                    ],
                }),
            ],
        });

        expect(roadmap.rule).toBe(TRACK[0]);
        expect(roadmap.targetWords.slice(0, 2)).toEqual(["improve", "decision"]);
        expect(roadmap.targetWords).toHaveLength(5);
    });

    it("изученные слова и слова прошлых уроков в целевые не попадают", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(TRACK[0], true, {
                    words: [{ word: "deadline", status: "produced" }],
                }),
            ],
            knownWords: ["improve"],
        });

        expect(roadmap.targetWords).not.toContain("deadline");
        expect(roadmap.targetWords).not.toContain("improve");
        expect(roadmap.targetWords).toHaveLength(5);
    });

    it("стоп-слово не становится целевым ни в новом уроке, ни в закреплении", () => {
        const stopWord = "the";
        // Новый урок: служебное слово не попадает в целевые, хотя оно есть в истории и словаре.
        const fresh = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(TRACK[0], true, {
                    words: [
                        { word: stopWord, status: "introduced" },
                        { word: "deadline", status: "produced" },
                    ],
                }),
            ],
            knownWords: [stopWord],
        });
        // Закрепление: seen-слова тоже отфильтрованы от служебных.
        const repeat = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(TRACK[0], false, {
                    words: [
                        { word: stopWord, status: "introduced" },
                        { word: "improve", status: "introduced" },
                    ],
                }),
            ],
        });

        expect(fresh.targetWords).not.toContain(stopWord);
        expect(fresh.targetWords).toHaveLength(5);
        expect(repeat.rule).toBe(TRACK[0]);
        expect(repeat.targetWords).not.toContain(stopWord);
        expect(repeat.targetWords).toContain("improve");
        expect(repeat.targetWords).toHaveLength(5);
    });

    it("слабые паттерны последних уроков переходят в новый урок", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [
                lesson(TRACK[0], true, {
                    weakPatterns: ["Present Simple", "артикли"],
                }),
                lesson(TRACK[0], true, {
                    weakPatterns: ["артикли", "порядок слов"],
                }),
            ],
        });

        expect(roadmap.weakPatterns).toEqual(["Present Simple", "артикли", "порядок слов"]);
    });

    it("чужая тема истории не ломает карту", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [lesson("Старое правило", true)],
        });

        expect(roadmap.rule).toBe(TRACK[0]);
    });

    it("карта детерминирована: та же история даёт ту же карту", () => {
        const input = { ...BASE, pastLessons: [lesson(TRACK[0], false)] };
        expect(buildRoadmap(input)).toEqual(buildRoadmap(input));
    });

    it("тема следующего урока не повторяет текущее правило", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(TRACK[0], false)] });

        expect(roadmap.rule).toBe(TRACK[0]);
        expect(roadmap.nextTopic).not.toBe(roadmap.rule);
    });

    it("тема следующего урока уходит на шаг дальше правила", () => {
        const roadmap = buildRoadmap({ ...BASE, pastLessons: [lesson(TRACK[0], true)] });

        expect(roadmap.rule).toBe(TRACK[1]);
        expect(roadmap.nextTopic).toBe(TRACK[2]);
    });

    it("освоенный трек обещает самое слабое правило и в теме следующего урока", () => {
        const roadmap = buildRoadmap({
            ...BASE,
            pastLessons: [...TRACK]
                .reverse()
                .map((topic) =>
                    lesson(
                        topic,
                        true,
                        topic === TRACK[2] ? { weakPatterns: ["Present Simple"] } : {}
                    )
                ),
        });

        expect(roadmap.rule).toBe(TRACK[2]);
        expect(roadmap.nextTopic).toBe(TRACK[2]);
    });
});
// ARCHITECT: тема следующего урока на момент финала: считается по фактической освоенности текущего урока и истории,
// а не по обещанию карты на старте (§ ТЗ-31).
describe("nextTopicAfter: тема на момент финала", () => {
    it("освоенный текущий урок уступает следующей неосвоенной теме", () => {
        const next = nextTopicAfter("ru", "B1", "speaking", TRACK[0], true, []);

        expect(next).not.toBe(TRACK[0]);
        expect(next).toBe(TRACK[1]);
    });

    it("неосвоенный урок не обещает закрепление дважды: тема уходит к следующей неосвоенной", () => {
        // Прошлый урок — та же тема: закрепление уже шло, второй раз оно в nextTopic не повторяется.
        const past = [lesson(TRACK[0], false)];
        const next = nextTopicAfter("ru", "B1", "speaking", TRACK[0], false, past);

        expect(next).not.toBe(TRACK[0]);
        expect(next).toBe(TRACK[1]);
    });

    it("дальше по треку пропускает освоенные темы", () => {
        const past = [lesson(TRACK[1], true), lesson(TRACK[2], true)];
        const next = nextTopicAfter("ru", "B1", "speaking", TRACK[0], true, past);

        expect(next).toBe(TRACK[3]);
    });
});
describe("трек тем", () => {
    it("каталог: пятнадцать тем в каждом треке, официальные названия без точки", () => {
        for (const locale of LOCALES) {
            const all: string[] = [];

            for (const mode of LESSON_MODES) {
                for (const band of BANDS) {
                    const topics = TOPIC_CATALOG[locale][mode][band];
                    const label = `${locale} ${mode} ${band}`;

                    expect(topics, label).toHaveLength(15);
                    for (const topic of topics) {
                        expect(topic, label).not.toMatch(/[.!?]/);
                        expect(topic.split(" ").length, topic).toBeGreaterThanOrEqual(3);
                        expect(topic.split(" ").length, topic).toBeLessThanOrEqual(12);
                    }
                    all.push(...topics);
                }
            }

            // ARCHITECT: внутри локали темы не повторяются: 4 режима × 3 полосы × 15 названий = 180 тем.
            expect(all.length, locale).toBe(180);
            expect(new Set(all).size, locale).toBe(all.length);
        }
    });

    it("названия тем — не инфинитивы: первое слово в форме названия", () => {
        // ARCHITECT: русский инфинитив оканчивается на -ть/-ться/-ти/-чь, но существительные на -ость тоже
        // кончаются на -ть, поэтому окончание -ость из проверки исключено.
        const russianInfinitive = (word: string): boolean =>
            /(ться|ти|чь)$/.test(word) || (/ть$/.test(word) && !/ость$/.test(word));

        for (const locale of LOCALES) {
            for (const mode of LESSON_MODES) {
                for (const band of BANDS) {
                    for (const topic of TOPIC_CATALOG[locale][mode][band]) {
                        const first = topic.split(" ")[0] ?? "";
                        const label = `${locale}: ${topic}`;

                        if (locale === "ru") expect(russianInfinitive(first), label).toBe(false);
                        else if (locale === "en") expect(first, label).not.toBe("to");
                        else expect(first, label).not.toMatch(/(ar|er|ir)$/);
                    }
                }
            }
        }
    });

    it("трек не повторяет тему до исчерпания: пятнадцать ходов дают пятнадцать разных тем", () => {
        const seen: string[] = [];
        let past: RoadmapLesson[] = [];

        for (let step = 0; step < TRACK.length; step += 1) {
            const roadmap = buildRoadmap({ ...BASE, pastLessons: past });

            expect(seen).not.toContain(roadmap.rule);
            seen.push(roadmap.rule);
            past = [lesson(roadmap.rule, true), ...past];
        }

        expect(seen).toEqual([...TRACK]);
    });

    it("освоенная тема не возвращается, пока в треке есть неосвоенные", () => {
        const past = TRACK.slice(0, 8)
            .reverse()
            .map((topic) => lesson(topic, true));
        const roadmap = buildRoadmap({ ...BASE, pastLessons: past });

        expect(TRACK.slice(0, 8)).not.toContain(roadmap.rule);
        expect(roadmap.rule).toBe(TRACK[8]);
    });

    it("уровни не пересекаются: A1 и B1 для одного режима — разные темы", () => {
        const basic = trackFor("ru", "A1", "speaking");
        const middle = trackFor("ru", "B1", "speaking");

        expect(basic).not.toEqual(middle);
        expect(middle).not.toContain(basic[0]);
        expect(buildRoadmap({ ...BASE, level: "A1" }).rule).not.toBe(
            buildRoadmap({ ...BASE, level: "B1" }).rule
        );
    });

    it("второй уровень полосы идёт со сдвигом: A1 ≠ A2, B1 ≠ B2, C1 ≠ C2", () => {
        expect(trackFor("ru", "A1", "speaking")[0]).not.toBe(trackFor("ru", "A2", "speaking")[0]);
        expect(trackFor("ru", "B1", "interview")[0]).not.toBe(trackFor("ru", "B2", "interview")[0]);
        expect(trackFor("ru", "C1", "grammar")[0]).not.toBe(trackFor("ru", "C2", "grammar")[0]);
    });
});
