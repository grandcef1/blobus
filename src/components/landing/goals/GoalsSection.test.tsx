import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_LEARNING_MODES } from "@/api/mocks/repetitors";
import i18n, { DEFAULT_LANGUAGE, ensureLanguage } from "@/lib/i18n";
import { GoalsSection } from "./GoalsSection";
import { PracticeSection } from "./PracticeSection";
import ru from "./ru.json";
import en from "./en.json";
import es from "./es.json";

afterEach(async () => {
    await i18n.changeLanguage(DEFAULT_LANGUAGE);
});

describe("Выбор цели и практика на лендинге", () => {
    it.each([
        { language: "ru", copy: ru },
        { language: "en", copy: en },
        { language: "es", copy: es },
    ] as const)(
        "показывает все режимы мастера и примеры на $language",
        async ({ language, copy }) => {
            expect(await ensureLanguage(language)).toBe(true);
            await i18n.changeLanguage(language);
            const props = {
                onModeChange: vi.fn(),
                renderCta: (label: string) => <a href="/onboarding">{label}</a>,
            };
            const { rerender } = render(<GoalsSection {...props} mode="speaking" />);
            expect(screen.getAllByRole("radio")).toHaveLength(MOCK_LEARNING_MODES.length);
            expect(screen.getByText(copy.goals.start)).toHaveTextContent("30");
            for (const { id } of MOCK_LEARNING_MODES) {
                rerender(<GoalsSection {...props} mode={id} />);
                const { label, prompt, task, cta } = copy.goals.modes[id];
                expect(screen.getByRole("radio", { name: label })).toBeChecked();
                expect(screen.getByText(prompt).parentElement).toHaveAttribute(
                    "aria-hidden",
                    "false"
                );
                expect(screen.getByText(task)).toBeInTheDocument();
                expect(screen.getByRole("link", { name: cta })).toBeVisible();
            }
            render(<PracticeSection cta={null} onAttempt={vi.fn()} />);
            expect(screen.getByText(copy.practice.examples.past.rule)).toBeVisible();
        }
    );

    it("передаёт выбор из группы с клавиатуры", async () => {
        const user = userEvent.setup();
        const onModeChange = vi.fn();
        const [first, second] = MOCK_LEARNING_MODES;
        render(<GoalsSection mode={first.id} onModeChange={onModeChange} renderCta={() => null} />);
        await user.tab();
        expect(screen.getByRole("radio", { checked: true })).toHaveFocus();
        await user.keyboard("{ArrowDown}");
        expect(onModeChange).toHaveBeenCalledWith(second.id);
    });

    it("разрешает исправить ответ и продолжить только после успеха", async () => {
        const user = userEvent.setup();
        const onAttempt = vi.fn();
        render(<PracticeSection cta={<a href="/onboarding">Старт</a>} onAttempt={onAttempt} />);
        await user.tab();
        await user.keyboard("{Enter}");
        expect(screen.getByRole("status")).toHaveTextContent(ru.practice.examples.past.hint);
        expect(screen.getByRole("group", { name: /Yesterday I go to the gym/ })).toBeVisible();
        expect(screen.queryByRole("link")).toBeNull();
        await user.tab();
        await user.keyboard(" ");
        expect(screen.getByRole("status")).toHaveTextContent(ru.practice.success);
        expect(screen.getByRole("group", { name: /Yesterday I went to the gym/ })).toBeVisible();
        await user.tab();
        expect(screen.getByRole("link")).toHaveFocus();
        await user.click(screen.getByRole("button", { name: "gone" }));
        expect(onAttempt.mock.calls).toEqual([[false], [true]]);
        expect(screen.getByRole("link")).toBeVisible();
    });

    it("меняет задание без переноса ответов и возвращается к началу", async () => {
        const user = userEvent.setup();
        const onAttempt = vi.fn();
        render(<PracticeSection cta={<a href="/onboarding">Старт</a>} onAttempt={onAttempt} />);
        for (const word of ["went", "on", "did she"]) {
            expect(screen.queryByRole("link")).toBeNull();
            expect(screen.getByRole("status")).toBeEmptyDOMElement();
            await user.click(screen.getByRole("button", { name: word }));
            expect(screen.getByRole("link")).toBeVisible();
            await user.click(screen.getByRole("button", { name: ru.practice.next }));
            await user.tab();
            expect(screen.getAllByRole("button")[0]).toHaveFocus();
        }
        expect(onAttempt.mock.calls).toEqual([[true], [true], [true]]);
        expect(screen.getByRole("button", { name: "go" })).toHaveAttribute("aria-pressed", "false");
    });
});
