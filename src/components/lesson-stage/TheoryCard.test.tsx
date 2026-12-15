import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TheoryCard } from "./TheoryCard";

describe("TheoryCard", () => {
    it("показывает правило, объяснение, форму и примеры отдельным разделом", () => {
        render(
            <TheoryCard
                rule="Present Perfect"
                theory={{
                    explanation: "Важен результат сейчас.",
                    formula: "have / has + past participle",
                    examples: ["I have just finished.", "Have you eaten yet?"],
                }}
            />
        );
        expect(screen.getByRole("region", { name: "Present Perfect" })).toBeVisible();
        expect(screen.getByRole("heading", { name: "Present Perfect" })).toBeVisible();
        expect(screen.getByText("Важен результат сейчас.")).toBeVisible();
        expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });
});
