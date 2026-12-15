import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ThinkingWaves } from "@/components/lesson-stage/ThinkingWaves";

describe("ThinkingWaves", () => {
    it("использует цвет репетитора и не занимает место в раскладке", () => {
        const { getByTestId } = render(
            <ThinkingWaves active reducedMotion={false} color="hsl(331 90% 60%)" />
        );
        const svg = getByTestId("thinking-waves");

        expect(svg.style.color).toBe("rgb(245, 61, 150)");
        expect(svg).toHaveClass("absolute", "pointer-events-none", "size-full");
        expect(svg.querySelectorAll("path")).toHaveLength(15);
        expect(svg).toHaveAttribute("data-moving", "true");
    });

    it("не запускает движение, когда состояние неактивно или включён reduced motion", () => {
        const { rerender, getByTestId } = render(
            <ThinkingWaves active={false} reducedMotion={false} color="white" />
        );
        expect(getByTestId("thinking-waves")).toHaveAttribute("data-moving", "false");

        rerender(<ThinkingWaves active reducedMotion color="white" />);
        expect(getByTestId("thinking-waves")).toHaveAttribute("data-moving", "false");
    });
});
