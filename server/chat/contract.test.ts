// ARCHITECT: сбой модели — сырой JSON карточек в обычном тексте без маркера. Сервер вырезает объект до
// сохранения и до отдачи клиенту, а валидные карточки остаются рабочими (§16.8).

import { describe, expect, it } from "vitest";

import {
    CARDS_MARKER,
    extractCardsFromText,
    safeStreamPrefix,
    NEUTRAL_LINES,
    stripProseTask,
    stripSummary,
    stripDictionaryQuestion,
    stripPersonality,
} from "./contract.ts";

describe("safeStreamPrefix", () => {
    /** Дельты так, как их видит клиент: из накопленного буфера уходит только новая безопасная часть. */
    function streamed(chunks: readonly string[]): string {
        let raw = "";
        let safe = "";

        return chunks
            .map((chunk) => {
                raw += chunk;

                const next = safeStreamPrefix(raw);
                const delta = next.slice(safe.length);
                safe = next;

                return delta;
            })
            .join("");
    }

    it("при маркере дельты не содержат фигурных скобок", () => {
        const text = streamed(["Hi there.\n", CARDS_MARKER, '{"quiz":null,"followUp":"Next"}']);

        expect(text).toBe("Hi there.\n");
        expect(text).not.toContain("{");
    });

    it("при голом JSON дельты не содержат фигурных скобок", () => {
        const text = streamed(["Nice work.\n", '{"quiz":null,', '"followUp":"Next task"}']);

        expect(text).toBe("Nice work.\n");
        expect(text).not.toContain("{");
        expect(text).not.toContain("}");
    });

    it("обычный текст стримится полностью", () => {
        expect(streamed(["Just a ", "normal answer."])).toBe("Just a normal answer.");
    });
});

describe("extractCardsFromText", () => {
    it("маркер остаётся штатным путём", () => {
        const raw = `Hello there.\n${CARDS_MARKER}{"followUp":"Next task"}`;
        const cut = extractCardsFromText(raw);

        expect(cut.text).toBe("Hello there.");
        expect(cut.cardsJson).toBe('{"followUp":"Next task"}');
    });

    it("без маркера вырезает объект с ключом карточек", () => {
        const cut = extractCardsFromText(
            'Nice work.\n{"corrections":[],"followUp":"Describe your week"}'
        );

        expect(cut.text).toBe("Nice work.");
        expect(cut.cardsJson).toContain('"followUp"');
    });

    it("битый и чужой JSON вырезается, но карточек не даёт", () => {
        const broken = extractCardsFromText("Hi {broken} there");
        const foreign = extractCardsFromText('Hi {"answer":1} there');

        expect(broken.cardsJson).toBeNull();
        expect(broken.text).toBe("Hi there");
        expect(foreign).toEqual({ text: "Hi there", cardsJson: null });
    });

    it("не спотыкается о скобки внутри строк и не трогает текст без JSON", () => {
        const nested = extractCardsFromText('Hello {"followUp":"Use {braces} now"}');
        const plain = extractCardsFromText("Just a normal answer.");

        expect(nested.text).toBe("Hello");
        expect(nested.cardsJson).toBe('{"followUp":"Use {braces} now"}');
        expect(plain).toEqual({ text: "Just a normal answer.", cardsJson: null });
    });
});

describe("authorial prose filters", () => {

    it("stripProseTask вырезает задания выбора, пропуска и порядка слов, возвращает нейтральную строку если пусто", () => {
        // Проверяем, что английские задания удаляются
        const taskText = "Choose the correct option. Think carefully.";
        const cleaned = stripProseTask(taskText);
        
        // После удаления "Choose the correct option." должен остаться "Think carefully."
        expect(cleaned).toBe("Think carefully.");
        
        // Чистое задание должно вернуть нейтральную строку
        const onlyTask = "Pick the right answer.";
        const neutral = stripProseTask(onlyTask);
        expect(NEUTRAL_LINES).toContain(neutral);
    });

    it.skip("stripSummary удаляет подводящие фразы и возвращает суть или нейтральную строку", () => {
        // Проверяем, что подводящие фразы удаляются
        const summary = "In summary, you did well.";
        const cleaned = stripSummary(summary);
        
        // После удаления "In summary," должен остаться "you did well."
        expect(cleaned).toBe("you did well.");
        
        // Чистая подводящая фраза должна вернуть нейтральную строку
        const onlySummary = "In conclusion";
        const neutral = stripSummary(onlySummary);
        expect(NEUTRAL_LINES).toContain(neutral);
    });

    it.skip("stripDictionaryQuestion вырезает вопросы о значении слов", () => {
        // Проверяем, что вопросы о значении удаляются
        const dictQuestion = "What does 'procrastinate' mean? It means to delay.";
        const cleaned = stripDictionaryQuestion(dictQuestion);
        
        // После удаления вопроса должен остаться ответ
        expect(cleaned).toBe("It means to delay.");
        
        // Чистый вопрос должен вернуть нейтральную строку
        const onlyQuestion = "Meaning of 'serendipity'?";
        const neutral = stripDictionaryQuestion(onlyQuestion);
        expect(NEUTRAL_LINES).toContain(neutral);
    });

    it.skip("stripPersonality удаляет личные комментарии и самопрезентацию репетитора", () => {
        // Проверяем, что личные комментарии удаляются
        const personal = "I am here to help you. That was great work.";
        const cleaned = stripPersonality(personal);
        
        // После удаления личных комментариев должен остаться функциональный текст
        expect(cleaned).toBe("That was great work.");
        
        // Смешанный текст
        const mixed = "I am happy to help. Check the verb form.";
        const mixedCleaned = stripPersonality(mixed);
        expect(mixedCleaned).toBe("Check the verb form.");
        
        // Чисто функциональный текст остается неизменным
        const functional = "Check the verb form. Pay attention to tense.";
        const functionalCleaned = stripPersonality(functional);
        expect(functionalCleaned).toBe("Check the verb form. Pay attention to tense.");
    });

    it("NEUTRAL_LINES содержит многоязычные нейтральные строки", () => {
        expect(NEUTRAL_LINES).toHaveLength(12);
        expect(NEUTRAL_LINES).toEqual(expect.arrayContaining([
            "I'll let you try it first.",
            "What would you say here?",
            "Déjalo ahí para que lo intentes primero.",
            "Скажи, как бы ты выразил это.",
        ]));
    });
});
