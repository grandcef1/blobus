// ARCHITECT: правки — значимые фрагменты: тест держит канон ТЗ-9 (компактные фрагменты вместо всей реплики,
// отбрасывание незначимого и выдуманного, смещения, несколько фрагментов и cap 3).

import { describe, expect, it } from "vitest";

import {
    MAX_CORRECTIONS,
    RULE_TEXTS,
    buildCorrections,
    fragmentCorrections,
} from "./corrections.ts";

const MESSAGE = "On weekends I sleep late and I go to the cinema.";

describe("fragmentCorrections", () => {
    it("режет правку «как было» = всё сообщение на компактные фрагменты", () => {
        const found = fragmentCorrections(
            [
                {
                    fragment: "I go to the cinema",
                    rule: "go -> went: простое прошедшее",
                    examples: ["I went to the cinema"],
                    errorType: "tense",
                },
            ],
            MESSAGE
        );

        expect(found).toHaveLength(1);
        // Кластер — только изменившееся слово плюс одно слово контекста с каждой стороны.
        expect(found[0]?.before).toBe("I go to");
        expect(found[0]?.after).toBe("I went to");
        expect(found[0]?.errorType).toBe("tense");
        expect(MESSAGE.slice(found[0]?.start ?? 0, found[0]?.end ?? 0)).toBe("I go to");
    });

    it("отбрасывает незначимое: строчная i, регистр и пунктуация", () => {
        const lowerI = fragmentCorrections(
            [{ fragment: "i", rule: "I", examples: ["I"], errorType: "form" }],
            "yes, i like tea"
        );
        const caseOnly = fragmentCorrections(
            [{ fragment: "Like", rule: "like", examples: ["like"], errorType: "form" }],
            "yes, Like tea"
        );
        const punctuation = fragmentCorrections(
            [{ fragment: "tea.", rule: "tea!", examples: ["tea!"], errorType: "form" }],
            "yes i like tea."
        );

        expect(lowerI).toEqual([]);
        expect(caseOnly).toEqual([]);
        expect(punctuation).toEqual([]);
    });

    it("отбрасывает выдуманное слово, которого нет в тексте ученика", () => {
        const found = fragmentCorrections(
            [
                {
                    fragment: "On weekends I sleep",
                    rule: "Present Simple",
                    examples: ["On weekends I sleep late"],
                    errorType: "tense",
                },
            ],
            "On weekends I sleep."
        );

        // «late» нет в тексте, это не служебное слово и не словоформа sleep -> кластер выдуман.
        expect(found).toEqual([]);
    });

    it("оставляет служебное слово и словоформу исходного слова", () => {
        const service = fragmentCorrections(
            [
                {
                    fragment: "I sleep",
                    rule: "be + -ing",
                    examples: ["I am sleep"],
                    errorType: "tense",
                },
            ],
            "On weekends I sleep"
        );
        const morphology = fragmentCorrections(
            [
                {
                    fragment: "I go",
                    rule: "прошедшее",
                    examples: ["I going"],
                    errorType: "tense",
                },
            ],
            "On weekends I go"
        );

        expect(service).toHaveLength(1);
        expect(service[0]?.after).toBe("I am sleep");
        expect(morphology).toHaveLength(1);
    });

    it("отбрасывает галлюцинацию: «как было» не встречается в сообщении", () => {
        const found = fragmentCorrections(
            [
                {
                    fragment: "I went to school",
                    rule: "прошедшее",
                    examples: ["I went to school"],
                    errorType: "tense",
                },
            ],
            MESSAGE
        );

        expect(found).toEqual([]);
    });

    it("возвращает несколько фрагментов с корректными смещениями и сортирует по позиции", () => {
        const found = fragmentCorrections(
            [
                {
                    fragment: "I sleep late",
                    rule: "sleep -> slept",
                    examples: ["I slept late"],
                    errorType: "tense",
                },
                {
                    fragment: "I go to",
                    rule: "go -> went",
                    examples: ["I went to"],
                    errorType: "tense",
                },
            ],
            MESSAGE
        );

        expect(found).toHaveLength(2);
        expect(found.map((item) => item.before)).toEqual(["I sleep late", "I go to"]);
        expect(found[0]?.start).toBeLessThan(found[1]?.start ?? 0);
        for (const item of found) expect(MESSAGE.slice(item.start, item.end)).toBe(item.before);
    });

    it("ограничивает число правок тремя", () => {
        const long = "a b c d e f g h";
        const found = fragmentCorrections(
            [
                { fragment: "a", rule: "1", examples: ["ax"], errorType: "form" },
                { fragment: "b", rule: "2", examples: ["bx"], errorType: "form" },
                { fragment: "c", rule: "3", examples: ["cx"], errorType: "form" },
                { fragment: "d", rule: "4", examples: ["dx"], errorType: "form" },
            ],
            long
        );

        expect(found).toHaveLength(MAX_CORRECTIONS);
        expect(found.map((item) => item.before)).toEqual(["a", "b", "c"]);
    });

    it("без правок возвращает пустой список", () => {
        expect(fragmentCorrections([], MESSAGE)).toEqual([]);
    });

    it("при лимите лексика отсекается первой, грамматика остаётся", () => {
        const found = fragmentCorrections(
            [
                { fragment: "a", rule: "лексика", examples: ["ax"], errorType: "lexis" },
                { fragment: "b", rule: "время", examples: ["bx"], errorType: "tense" },
                { fragment: "c", rule: "форма", examples: ["cx"], errorType: "form" },
                { fragment: "d", rule: "порядок", examples: ["dx"], errorType: "order" },
            ],
            "a b c d e f"
        );

        expect(found).toHaveLength(3);
        expect(found.map((item) => item.errorType)).toEqual(["tense", "form", "order"]);
        expect(found.map((item) => item.before)).toEqual(["b", "c", "d"]);
    });
});

describe("buildCorrections", () => {
    const SOURCE = "Yesterday I go to the cinema with my friend.";
    const CORRECTED = "Yesterday I went to the cinema with my friend.";

    it("режет фрагменты диффом реплики и исправленного предложения, смещения — по реплике", () => {
        const found = buildCorrections(SOURCE, CORRECTED, [], "ru");

        expect(found).toHaveLength(1);
        expect(found[0]?.before).toBe("I go to");
        expect(found[0]?.after).toBe("I went to");
        // Без подсказки вид выводится детерминированно: состав слов разный и вспомогательного глагола нет.
        expect(found[0]?.errorType).toBe("form");
        expect(found[0]?.rule).toBe(RULE_TEXTS.form.ru);
        expect(SOURCE.slice(found[0]?.start ?? 0, found[0]?.end ?? 0)).toBe("I go to");
    });

    it("выводит order и tense без подсказки модели", () => {
        const order = buildCorrections("I like tea", "I tea like", [], "en");
        const tense = buildCorrections("I go yesterday", "I was go yesterday", [], "en");

        expect(order[0]?.errorType).toBe("order");
        expect(order[0]?.rule).toBe(RULE_TEXTS.order.en);
        expect(tense[0]?.errorType).toBe("tense");
        expect(tense[0]?.rule).toBe(RULE_TEXTS.tense.en);
    });

    it("берёт правило и вид ошибки из подсказки, пересекающейся с кластером", () => {
        const found = buildCorrections(
            SOURCE,
            CORRECTED,
            [
                {
                    fragment: "I go to",
                    rule: "Past Simple: go -> went",
                    examples: [],
                    errorType: "tense",
                },
            ],
            "ru"
        );

        expect(found[0]?.rule).toBe("Past Simple: go -> went");
        expect(found[0]?.errorType).toBe("tense");
    });

    it("отбрасывает незначимое: регистр, пунктуацию, пробелы и строчную i", () => {
        expect(buildCorrections("yes i like tea.", "Yes I like tea!", [], "ru")).toEqual([]);
    });

    it("без correctedMessage работает прежний алгоритм по подсказкам", () => {
        const found = buildCorrections(
            SOURCE,
            null,
            [{ fragment: "I go to", rule: "x", examples: ["I went to"], errorType: "tense" }],
            "ru"
        );

        expect(found[0]?.before).toBe("I go to");
        expect(found[0]?.errorType).toBe("tense");
        expect(found[0]?.rule).toBe("x");
    });
});
