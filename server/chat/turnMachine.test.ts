// ARCHITECT: машина хода — чистые правила «одна задача за раз»: реплика считается ответом по сути по числу слов
// и раскладке, а не по ответу клиента (§16.8). Ядро проверяется без БД.

import { describe, expect, it } from "vitest";

import { MIN_ANSWER_WORDS, isMostlyCyrillic, isOffTopic, wordCount } from "./turnMachine.ts";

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
