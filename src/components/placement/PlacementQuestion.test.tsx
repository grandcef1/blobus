import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlacementQuestion } from "./PlacementQuestion";
import { QuizOptionButton } from "@/components/shared/QuizOptionButton";
import type { PlacementItem } from "@/types/placement";

const item: PlacementItem = {
    id: "selection",
    skill: "grammar",
    level: "A1",
    prompt: "Choose an option",
    options: [
        { id: "a", text: "First" },
        { id: "b", text: "Second" },
    ],
};

describe("placement answer selection", () => {
    it("keeps the submitted choice identifiable while locking all answers", () => {
        const onSelect = vi.fn();
        const { rerender } = render(
            <PlacementQuestion
                item={item}
                number={1}
                total={2}
                selectedOptionId={null}
                onSelect={onSelect}
            />
        );
        fireEvent.click(screen.getByRole("button", { name: "Second" }));
        expect(onSelect).toHaveBeenCalledWith("b");
        rerender(
            <PlacementQuestion
                item={item}
                number={1}
                total={2}
                selectedOptionId="b"
                onSelect={onSelect}
            />
        );
        expect(screen.getByRole("button", { name: "Second", pressed: true })).toHaveAttribute(
            "data-selected",
            "true"
        );
        expect(screen.getByRole("button", { name: "First", pressed: false })).toHaveAttribute(
            "data-selected",
            "false"
        );
        for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "First" }));
        expect(onSelect).toHaveBeenCalledTimes(1);
    });

    it("preserves existing quiz callers without a selected prop", () => {
        render(
            <QuizOptionButton
                marker="A"
                text="Existing option"
                state="correct"
                disabled
                onSelect={vi.fn()}
            />
        );
        const button = screen.getByRole("button", { name: "Existing option" });
        expect(button).not.toHaveAttribute("aria-pressed");
        expect(button).not.toHaveAttribute("data-selected");
    });
});
