// ARCHITECT: карточка исправления — порядок строк и двойная подача: цвет плюс начертание, поэтому она читается
// и без цвета. Проверяются классы, потому что jsdom цвет не считает (§8.2).

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ChatCorrection } from "@/api/chat";
import { CorrectionsRow } from "@/components/chat/messages/CorrectionsRow";
import {
    highlightFixed,
    fragmentText,
    splitExample,
} from "@/components/chat/messages/correctionText";
import { renderWithProviders } from "@/test/utils";

const SOURCE = "Yesterday I go to the cinema with my friend.";
const CORRECTED = "I went to";

const CORRECTION: ChatCorrection = {
    fragment: "I go to",
    rule: "went — простое прошедшее для завершённого действия",
    examples: [CORRECTED, "I went home early."],
    kind: "error",
    start: 10,
    end: 17,
};

describe("CorrectionsRow", () => {
    it("4.1 показывает пару «как было — как верно» фрагментом и дублирует цвет начертанием", () => {
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[CORRECTION]} source={SOURCE} level="B1" />
        );

        // Неверный фрагмент красный (семантически) и зачёркнутый: начертание дублирует цвет.
        const wrongFragment = screen.getByText("I go to");

        expect(wrongFragment.className).toContain("line-through");
        expect(wrongFragment.className).toContain("text-red-300/90");
        // ARCHITECT: карточка показывает только фрагмент правки, а не всю реплику ученика.
        expect(container.textContent).toContain("I go to");
        expect(container.textContent).not.toContain(SOURCE);

        // Верный вариант: изменившееся слово зелёное и жирное.
        const fixedFragments = screen.getAllByText("went");

        expect(fixedFragments[0]?.className).toContain("emerald");
        expect(fixedFragments[0]?.className).toContain("font-semibold");

        // Правило стоит строкой тела, разделённой волосяной линией сверху.
        expect(screen.getByText(CORRECTION.rule).closest("section")?.className).toContain(
            "border-t"
        );
    });

    it("4.7 несколько правок дают несколько подчёркнутых фрагментов", () => {
        // Вторая правка — старая запись без смещений: фрагмент ищется в реплике подстрокой.
        const second: ChatCorrection = {
            fragment: "with my friend",
            rule: "friends — множественное число",
            examples: ["with my friends"],
            kind: "error",
        };
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[CORRECTION, second]} source={SOURCE} level="B1" />
        );

        expect(screen.getByText("I go to").className).toContain("line-through");
        expect(screen.getByText("with my friend").className).toContain("line-through");
        // Каждая правка — своя карточка, но реплика целиком не повторяется ни в одной.
        expect(container.textContent).not.toContain(SOURCE);
    });

    it("4.8 старая правка без смещений ищется в реплике подстрокой", () => {
        const legacy: ChatCorrection = {
            fragment: "I go to",
            rule: "went — прошедшее",
            examples: ["I went to"],
            kind: "error",
        };
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[legacy]} source={SOURCE} level="B1" />
        );

        expect(container.textContent).toContain("I go to");
        expect(container.textContent).not.toContain(SOURCE);
        expect(fragmentText(SOURCE, legacy)).toBe("I go to");
    });

    it("4.2 первая строка — исправленный вариант, остальные примеры идут списком", () => {
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[CORRECTION]} source={SOURCE} level="B1" />
        );

        expect(container.textContent).toContain(CORRECTED);
        expect(container.textContent).toContain("I went home early.");
    });

    it("4.3 перевод примеров показывается только на A1-A2", () => {
        const withTranslation: ChatCorrection = {
            ...CORRECTION,
            examples: [CORRECTED, "I went home early. — Я пошёл домой рано."],
        };

        const a2 = renderWithProviders(
            <CorrectionsRow corrections={[withTranslation]} source={SOURCE} level="A2" />
        );

        expect(screen.getByText("Я пошёл домой рано.")).toBeInTheDocument();
        // На A2 строка примера разрезана: английский текст и перевод стоят отдельными строками.
        expect(a2.container.textContent).toContain("I went home early.");
        a2.unmount();

        const b1 = renderWithProviders(
            <CorrectionsRow corrections={[withTranslation]} source={SOURCE} level="B1" />
        );

        // ARCHITECT: на B1 перевод не показывается отдельной строкой: модель его на этом уровне и не пишет, а
        // интерфейс строку не режет и ничего не выдумывает.
        expect(screen.queryByText("Я пошёл домой рано.")).not.toBeInTheDocument();
        expect(b1.container.textContent).toContain("I went home early. — Я пошёл домой рано.");
    });

    it("4.4 без правок карточки нет", () => {
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[]} source={null} level="B1" />
        );

        expect(container.firstChild).toBeNull();
    });

    it("4.6 фрагменты помечены семантическим цветом, вложенных подложек нет", () => {
        const { container } = renderWithProviders(
            <CorrectionsRow corrections={[CORRECTION]} source={SOURCE} level="B1" />
        );

        // ARCHITECT: неверный фрагмент красный, верный — зелёный; начертание дублирует цвет, поэтому карточка
        // читается и без него (§спец. 3).
        const wrongFragment = screen.getByText("I go to");

        expect(wrongFragment.className).toContain("text-red-300/90");
        expect(wrongFragment.className).toContain("line-through");
        expect(screen.getAllByText("went")[0]?.className).toContain("text-emerald-300/90");

        // ARCHITECT: «как было», «как верно», правило и примеры — четыре раздела без собственной поверхности.
        const sections = [...container.querySelectorAll("section")];

        expect(sections).toHaveLength(4);
        for (const section of sections) {
            expect(section.className).not.toContain("bg-");
            expect(section.className).not.toContain("rounded-");
        }

        // ARCHITECT: разделы разделяет волосяная линия сверху, а не подложка.
        expect(sections.some((section) => section.className.includes("border-t"))).toBe(true);
    });

    it("4.5 подсветка исправления не выдумывает текст и режет перевод по тире", () => {
        expect(highlightFixed("I go home", "I went home")).toEqual([
            { text: "I ", fixed: false },
            { text: "went", fixed: true },
            { text: " home", fixed: false },
        ]);
        // Неизменённое предложение подсвечивать нечем.
        expect(highlightFixed("I go home", "I go home")).toEqual([
            { text: "I go home", fixed: false },
        ]);
        expect(splitExample("I went home. — Я пошёл домой.", true).translation).toBe(
            "Я пошёл домой."
        );
        expect(splitExample("I went home. — Я пошёл домой.", false).translation).toBeNull();
    });
});
