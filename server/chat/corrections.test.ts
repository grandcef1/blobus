// ARCHITECT: правки — значимые фрагменты: тест держит канон ТЗ-9 (компактные фрагменты вместо всей реплики,
// отбрасывание незначимого и выдуманного, смещения, несколько фрагментов и cap 3).

import { describe, expect, it } from "vitest";

import {
    MAX_CORRECTIONS,
    RULE_TEXTS,
    buildCorrections,
    fragmentCorrections,
    patternOf,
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
        const result = buildCorrections(SOURCE, CORRECTED, [], "ru");
        const found = result.fragments;

        expect(result.reason).toBe("diff");
        expect(found).toHaveLength(1);
        expect(found[0]?.before).toBe("I go to");
        expect(found[0]?.after).toBe("I went to");
        // Без подсказки вид выводится детерминированно: состав слов разный и вспомогательного глагола нет.
        expect(found[0]?.errorType).toBe("form");
        expect(found[0]?.rule).toBe(RULE_TEXTS.form.ru);
        expect(SOURCE.slice(found[0]?.start ?? 0, found[0]?.end ?? 0)).toBe("I go to");
    });

    it("выделяет пропущенные части в коротком представлении ученика", () => {
        const source = "My name German. I f Belarus";
        const result = buildCorrections(source, "My name is German. I am from Belarus.", [], "en");

        expect(result.reason).toBe("diff");
        expect(result.fragments).toHaveLength(2);
        expect(result.fragments.map(({ before }) => before)).toEqual([
            "name German",
            "I f Belarus",
        ]);
        expect(result.fragments.map(({ after }) => after)).toEqual([
            "name is German",
            "I am from Belarus",
        ]);
    });

    it("выводит order и tense без подсказки модели", () => {
        const order = buildCorrections("I like tea", "I tea like", [], "en").fragments;
        const tense = buildCorrections("I go yesterday", "I was go yesterday", [], "en").fragments;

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
        ).fragments;

        expect(found[0]?.rule).toBe("Past Simple: go -> went");
        expect(found[0]?.errorType).toBe("tense");
    });

    it("отбрасывает незначимое: регистр, пунктуацию, пробелы и строчную i", () => {
        expect(buildCorrections("yes i like tea.", "Yes I like tea!", [], "ru").fragments).toEqual(
            []
        );
    });

    it("апостроф не делает кластер значимым: dont и don't — одна тривиальная правка", () => {
        expect(
            buildCorrections("I dont like tea.", "I don't like tea.", [], "en").fragments
        ).toEqual([]);
        expect(
            fragmentCorrections(
                [{ fragment: "dont", rule: "don't", examples: ["don't"], errorType: "form" }],
                "I dont like tea"
            )
        ).toEqual([]);
    });

    it("типографский апостроф не даёт ложной правки против прямого", () => {
        // Прямой и типографский апострофы — одно слово: правка не создаётся ни диффом, ни подсказкой (§ ТЗ-30).
        expect(
            buildCorrections("I don’t like tea.", "I don't like tea.", [], "en").fragments
        ).toEqual([]);
        expect(
            fragmentCorrections(
                [{ fragment: "don’t", rule: "don't", examples: ["don't"], errorType: "form" }],
                "I don’t like tea"
            )
        ).toEqual([]);
    });

    it("перестановка склеивается в один кластер порядка", () => {
        const reordered = buildCorrections("I like green tea", "I green tea like", [], "en");

        expect(reordered.reason).toBe("diff");
        expect(reordered.fragments).toHaveLength(1);
        expect(reordered.fragments[0]?.errorType).toBe("order");
    });

    it("без correctedMessage работает прежний алгоритм по подсказкам", () => {
        const result = buildCorrections(
            SOURCE,
            null,
            [{ fragment: "I go to", rule: "x", examples: ["I went to"], errorType: "tense" }],
            "ru"
        );

        expect(result.reason).toBe("hints");
        expect(result.fragments[0]?.before).toBe("I go to");
        expect(result.fragments[0]?.errorType).toBe("tense");
        expect(result.fragments[0]?.rule).toBe("x");
    });

    it("без модели исправляет только два однозначных пропуска, локализуя правило", () => {
        const source = "My name German. I from Belarus.";
        for (const locale of ["ru", "en", "es"] as const) {
            const result = buildCorrections(source, "", [], locale);
            expect(result.reason).toBe("hints");
            expect(result.fragments.map(({ before }) => before)).toEqual([
                "My name German",
                "I from Belarus.",
            ]);
            expect(result.fragments.map(({ after }) => after)).toEqual([
                "My name is German",
                "I am from Belarus",
            ]);
            expect(result.fragments.every(({ rule }) => rule === RULE_TEXTS.form[locale])).toBe(
                true
            );
        }
    });

    it("без модели не угадывает похожие конструкции и не interprets I f", () => {
        for (const source of [
            "My name is German.",
            "My name means German.",
            "I came from Belarus.",
            "I f Belarus.",
        ]) {
            expect(buildCorrections(source, null, [], "en").fragments).toEqual([]);
        }
    });

    it("guard минимальной правки: переписанное предложение недоверенно — правит путь подсказок", () => {
        const result = buildCorrections(
            "I go to school every day",
            "We quickly walked towards the station",
            [{ fragment: "go", rule: "go -> went", examples: ["went"], errorType: "tense" }],
            "ru"
        );

        expect(result.reason).toBe("guard_minimal");
        expect(result.fragments[0]?.before).toBe("go");
        expect(result.fragments[0]?.rule).toBe("go -> went");
    });

    it("перестановка слов не считается крупной правкой: guard не срабатывает", () => {
        expect(buildCorrections("I like tea", "I tea like", [], "en").reason).toBe("diff");
    });

    it("длинное предложение с крупной правкой проходит: лимит 0.75, а не половина", () => {
        // Шестнадцать слов, девять заменены подряд: доля замен выше половины, но ниже 0.75 — правка минимальна.
        const source =
            "Yesterday my brother walked slowly to the old shop near the river bank in the morning";
        const corrected =
            "Yesterday my sister drove quickly past a new store beside our river bank in the morning";
        const result = buildCorrections(source, corrected, [], "ru");

        expect(result.reason).toBe("diff");
        expect(result.fragments).toHaveLength(1);
    });

    it("добавленное служебное слово не делает правку выдумкой", () => {
        const future = buildCorrections("I go to school", "I will go to school", [], "en");
        const conditional = buildCorrections("I go there", "I would go there", [], "en");

        expect(future.reason).toBe("diff");
        expect(future.fragments).toHaveLength(1);
        expect(future.fragments[0]?.after).toContain("will");
        expect(conditional.fragments).toHaveLength(1);
    });
});

describe("patternOf", () => {
    it("различает конкретные паттерны ошибок", () => {
        expect(
            patternOf(
                { before: "there is a bank", after: "is there a bank", errorType: "form" },
                "Is there a bank"
            )
        ).toBe("there_is_question");
        expect(patternOf({ before: "I not have", after: "I am", errorType: "form" }, "I am")).toBe(
            "there_is_negative"
        );
        expect(patternOf({ before: "I go", after: "I went", errorType: "form" }, "I went")).toBe(
            "past_simple"
        );
        expect(
            patternOf({ before: "He drink", after: "He drinks", errorType: "form" }, "He drinks")
        ).toBe("third_person_s");
        expect(
            patternOf({ before: "I dont", after: "I don't", errorType: "form" }, "I don't")
        ).toBe("negation_apostrophe");
        expect(
            patternOf(
                { before: "I saw elephant", after: "I saw an elephant", errorType: "form" },
                "I saw an elephant"
            )
        ).toBe("article");
        expect(
            patternOf(
                { before: "I tea like", after: "I like tea", errorType: "order" },
                "I like tea"
            )
        ).toBe("word_order");
        expect(
            patternOf(
                { before: "do breakfast", after: "have breakfast", errorType: "lexis" },
                "have breakfast"
            )
        ).toBe("collocation_have");
    });

    it("иначе отдаёт ключ вида ошибки (fallback)", () => {
        expect(patternOf({ before: "I am", after: "I is", errorType: "form" }, "I is")).toBe(
            "form"
        );
        expect(patternOf({ before: "I am", after: "I is", errorType: "tense" }, "I is")).toBe(
            "tense"
        );
    });

    it("опечатка внутри корня даёт паттерн spelling, а форма слова — нет", () => {
        expect(
            patternOf({ before: "yesterday", after: "yestarday", errorType: "form" }, "yestarday")
        ).toBe("spelling");
        expect(patternOf({ before: "friend", after: "frend", errorType: "form" }, "frend")).toBe(
            "spelling"
        );
        expect(
            patternOf({ before: "because", after: "becuase", errorType: "form" }, "becuase")
        ).toBe("spelling");
        // Множественное число и третье лицо — форма, а не опечатка.
        expect(
            patternOf({ before: "friend", after: "friends", errorType: "form" }, "friends")
        ).toBe("third_person_s");
        expect(patternOf({ before: "drink", after: "drinks", errorType: "form" }, "drinks")).toBe(
            "third_person_s"
        );
    });

    it("третье лицо: +es, y→ies и have→has, а не fallback на вид ошибки", () => {
        expect(patternOf({ before: "go", after: "goes", errorType: "form" }, "goes")).toBe(
            "third_person_s"
        );
        expect(patternOf({ before: "do", after: "does", errorType: "form" }, "does")).toBe(
            "third_person_s"
        );
        expect(patternOf({ before: "watch", after: "watches", errorType: "form" }, "watches")).toBe(
            "third_person_s"
        );
        expect(patternOf({ before: "fix", after: "fixes", errorType: "form" }, "fixes")).toBe(
            "third_person_s"
        );
        expect(patternOf({ before: "study", after: "studies", errorType: "form" }, "studies")).toBe(
            "third_person_s"
        );
        expect(patternOf({ before: "have", after: "has", errorType: "form" }, "has")).toBe(
            "third_person_s"
        );
        // Fallback на вид ошибки для этих пар больше не ожидается: их разбирает третье лицо.
        expect(patternOf({ before: "go", after: "goes", errorType: "form" }, "goes")).not.toBe(
            "form"
        );
    });
});
