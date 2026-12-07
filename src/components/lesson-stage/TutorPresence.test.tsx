import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { TutorPresence } from "@/components/lesson-stage/TutorPresence";
import type { PoseOutput, StageState } from "@/lib/lesson-stage/pose";

const TUTOR = MOCK_BLOBATARS[0];

const STATES: StageState[] = [
    "idle",
    "listening",
    "thinking",
    "speaking",
    "praised",
    "correcting",
    "concerned",
    "paused",
];

function pose(state: StageState, overrides: Partial<PoseOutput> = {}): PoseOutput {
    return {
        state,
        gaze: { x: 0, y: 0 },
        scale: 1,
        breathing: false,
        rings: "off",
        oneShot: null,
        motionEnabled: true,
        ...overrides,
    };
}

describe("TutorPresence", () => {
    it("рендерится в каждом из восьми состояний", () => {
        for (const state of STATES) {
            const { container, unmount } = render(
                <TutorPresence tutor={TUTOR} pose={pose(state)} reducedMotion={false} visible />
            );
            expect(container.querySelector('[role="img"]')).not.toBeNull();
            unmount();
        }
    });

    it("aria-label содержит имя репетитора", () => {
        render(<TutorPresence tutor={TUTOR} pose={pose("idle")} reducedMotion={false} visible />);
        expect(screen.getByRole("img").getAttribute("aria-label")).toContain(TUTOR.name);
    });

    it("число колец зависит от режима", () => {
        const thinking = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("thinking", { rings: "thinking" })}
                reducedMotion={false}
                visible
            />
        );
        expect(thinking.container.querySelectorAll(".rounded-full")).toHaveLength(3);
        thinking.unmount();

        const listening = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("listening", { rings: "listening" })}
                reducedMotion={false}
                visible
            />
        );
        expect(listening.container.querySelectorAll(".rounded-full")).toHaveLength(2);
        listening.unmount();

        const off = render(
            <TutorPresence tutor={TUTOR} pose={pose("idle")} reducedMotion={false} visible />
        );
        expect(off.container.querySelectorAll(".rounded-full")).toHaveLength(0);
        off.unmount();
    });

    it("gazeClass присутствует на обёртке", () => {
        const { container } = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("thinking", { gaze: { x: -3, y: -4 } })}
                reducedMotion={false}
                visible
            />
        );

        const wrapper = container.querySelector('[class*="--mo-track-x"]');
        expect(wrapper).not.toBeNull();
        expect(wrapper?.className).toContain("[--mo-track-x:-3]");
    });
});
