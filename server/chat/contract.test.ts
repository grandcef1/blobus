// ARCHITECT: сбой модели — сырой JSON карточек в обычном тексте без маркера. Сервер вырезает объект до
// сохранения и до отдачи клиенту, а валидные карточки остаются рабочими (§16.8).

import { describe, expect, it } from "vitest";

import { CARDS_MARKER, extractCardsFromText } from "./contract.ts";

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
