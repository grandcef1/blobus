// ARCHITECT: регрессия контента банка: предложения викторин не должны содержать неверных коллокаций (finished the
// deadline), обязаны покрывать формы deadline и не повторять пример карточки. Тест герметичный: только каталог.
import { describe, expect, it } from "vitest";

import {
    SEED_SCENES,
    WORD_BANK,
    WORD_QUIZ_BANK,
    quizBank,
    sceneSetting,
    wordExample,
} from "./lessonCatalog.ts";
import { normalizeSentence } from "./lessonState.ts";

/** Ложная коллокация, которую репетитор потом сам исправлял: запрещена в любом регистре. */
const FORBIDDEN = /finished\s+(the\s+)?deadline/i;
/** Допустимые формы deadline: ученик видит их в банке, а не только в примере карточки. */
const DEADLINE_FORMS = [
    /meet the deadline/i,
    /miss(?:ed)? the deadline/i,
    /mov(?:e|ed) the deadline/i,
    /extend(?:ed)? the deadline/i,
];

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Подпись предложения с пропуском на месте слова: так анти-спойлер сравнивает банк с примером карточки. */
function gapSignature(sentence: string, term: string): string {
    return normalizeSentence(
        sentence.replace(new RegExp(`\\b${escapeRegExp(term)}\\b`, "i"), "___")
    );
}

describe("sceneSetting", () => {
    it("сцена карточки знакомства локализована: en/es без кириллицы, ru — каталог", () => {
        for (const scene of SEED_SCENES) {
            expect(sceneSetting(scene.id, "ru")).toBe(scene.setting);
            expect(sceneSetting(scene.id, "en")).not.toMatch(/[а-яё]/i);
            expect(sceneSetting(scene.id, "es")).not.toMatch(/[а-яё]/i);
        }

        // Неизвестная локаль в рантайме ведёт себя как русская.
        expect(sceneSetting("airport", "de" as "ru")).toBe(SEED_SCENES[0]?.setting);
    });
});

describe("контент банка викторин", () => {
    const terms = Object.keys(WORD_BANK);

    it("банк покрывает все слова каталога и не содержит finished deadline", () => {
        expect(Object.keys(WORD_QUIZ_BANK).sort()).toEqual([...terms].sort());

        for (const term of terms) {
            expect(wordExample(term)).not.toMatch(FORBIDDEN);

            for (const sentence of quizBank(term)) expect(sentence).not.toMatch(FORBIDDEN);
        }
    });

    it("для deadline есть формы meet, miss, move и extend", () => {
        const bank = quizBank("deadline").join(" ");

        for (const form of DEADLINE_FORMS) expect(bank).toMatch(form);
    });

    it("у каждого слова не меньше трёх предложений, все отличны от примера карточки", () => {
        for (const term of terms) {
            const bank = quizBank(term);
            const example = gapSignature(WORD_BANK[term].example, term);
            const signatures = bank.map((sentence) => gapSignature(sentence, term));

            expect(bank.length).toBeGreaterThanOrEqual(3);
            expect(signatures).not.toContain(example);
            // Дубли внутри банка не нужны: повтор предложения не тренирует слово заново.
            expect(new Set(signatures).size).toBe(signatures.length);
        }
    });

    it("длины строк в границах схем карточек", () => {
        for (const term of terms) {
            const entry = WORD_BANK[term];

            expect(entry.example.length).toBeLessThanOrEqual(300);

            for (const sentence of quizBank(term)) {
                const words = sentence.split(/\s+/).filter((word) => word !== "");

                expect(sentence.length).toBeLessThanOrEqual(300);
                // Сборка слова ограничена 2..12 токенами по 60 символов, пропуск — prompt до 300.
                expect(words.length).toBeGreaterThanOrEqual(2);
                expect(words.length).toBeLessThanOrEqual(12);

                for (const word of words) expect(word.length).toBeLessThanOrEqual(60);
                expect(
                    `Fill in the gap: ${gapSignature(sentence, term)}`.length
                ).toBeLessThanOrEqual(300);
            }

            expect(`Choose the right option: ${entry.example}`.length).toBeLessThanOrEqual(300);
        }
    });
});
