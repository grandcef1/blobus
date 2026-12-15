import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { StudentAnnotation } from "@/components/lesson-stage/StudentAnnotation";
import type { StageAnnotation } from "@/lib/lesson-stage/contract";

const ANNOTATION: StageAnnotation = {
    text: "I goed to school yesterday.",
    spans: [
        { fragment: "goed", correctionId: "c1", start: 2, end: 6 },
        { fragment: "yesterday", correctionId: "c2", start: 17, end: 26 },
    ],
};

describe("StudentAnnotation", () => {
    it("renders nothing without annotation", () => {
        const { container } = render(
            <StudentAnnotation
                annotation={null}
                onFocusCorrection={vi.fn()}
                reducedMotion={false}
            />
        );

        expect(container).toBeEmptyDOMElement();
    });

    it("renders the latest reply when spans are empty", () => {
        const { container } = render(
            <StudentAnnotation
                annotation={{ text: "plain", spans: [] }}
                onFocusCorrection={vi.fn()}
                reducedMotion={false}
            />
        );

        expect(container).toHaveTextContent("plain");
    });

    it("keeps the whole text without loss", () => {
        const { container } = render(
            <StudentAnnotation
                annotation={ANNOTATION}
                onFocusCorrection={vi.fn()}
                reducedMotion={false}
            />
        );

        expect(container.textContent).toBe(ANNOTATION.text);
    });

    it("renders one button per span", () => {
        render(
            <StudentAnnotation
                annotation={ANNOTATION}
                onFocusCorrection={vi.fn()}
                reducedMotion={false}
            />
        );

        expect(screen.getAllByRole("button")).toHaveLength(ANNOTATION.spans.length);
    });

    it("reports the span correction id on click", () => {
        const onFocusCorrection = vi.fn();

        render(
            <StudentAnnotation
                annotation={ANNOTATION}
                onFocusCorrection={onFocusCorrection}
                reducedMotion={false}
            />
        );

        fireEvent.click(screen.getByRole("button", { name: "goed" }));
        expect(onFocusCorrection).toHaveBeenLastCalledWith("c1");

        fireEvent.click(screen.getByRole("button", { name: "yesterday" }));
        expect(onFocusCorrection).toHaveBeenLastCalledWith("c2");
    });

    it("renders under reduced motion without errors", () => {
        render(
            <StudentAnnotation annotation={ANNOTATION} onFocusCorrection={vi.fn()} reducedMotion />
        );

        expect(screen.getAllByRole("button")).toHaveLength(ANNOTATION.spans.length);
    });
});
