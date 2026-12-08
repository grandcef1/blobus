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

    it("волна-эхо одна в каждом режиме", () => {
        const waveCount = (rings: PoseOutput["rings"]) =>
            render(
                <TutorPresence
                    tutor={TUTOR}
                    pose={pose("thinking", { rings })}
                    reducedMotion={false}
                    visible
                />
            ).container.querySelectorAll('[data-testid="presence-wave"]').length;

        expect(waveCount("thinking")).toBe(1);
        expect(waveCount("listening")).toBe(1);
        expect(waveCount("off")).toBe(1);
    });

    it("волна одна и в thinking, и в покое", () => {
        const waveCount = (state: StageState) =>
            render(
                <TutorPresence tutor={TUTOR} pose={pose(state)} reducedMotion={false} visible />
            ).container.querySelectorAll('[data-testid="presence-wave"]').length;

        expect(waveCount("thinking")).toBe(1);
        expect(waveCount("idle")).toBe(1);
    });

    it("точек ожидания нет ни в одном состоянии", () => {
        for (const state of STATES) {
            const { container, unmount } = render(
                <TutorPresence tutor={TUTOR} pose={pose(state)} reducedMotion={false} visible />
            );

            expect(container.querySelectorAll('[data-testid="waiting-dot"]')).toHaveLength(0);
            unmount();
        }
    });

    it("reducedMotion оставляет одну волну и убирает точки", () => {
        const { container } = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("thinking", { rings: "thinking" })}
                reducedMotion
                visible
            />
        );

        expect(container.querySelectorAll('[data-testid="waiting-dot"]')).toHaveLength(0);
        expect(container.querySelectorAll('[data-testid="presence-wave"]')).toHaveLength(1);
    });

    it("при скрытой вкладке персонаж и волна остаются на месте", () => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });

        const { container } = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("thinking", { rings: "thinking" })}
                reducedMotion={false}
                visible
            />
        );

        expect(container.querySelector('[role="img"]')).not.toBeNull();
        expect(container.querySelectorAll('[data-testid="presence-wave"]')).toHaveLength(1);

        Object.defineProperty(document, "hidden", { value: false, configurable: true });
    });

    it("gazeClass присутствует на обёртке", () => {
        const { container } = render(
            <TutorPresence
                tutor={TUTOR}
                pose={pose("thinking", { gaze: { x: -2, y: -2 } })}
                reducedMotion={false}
                visible
            />
        );

        const wrapper = container.querySelector('[class*="--mo-track-x"]');
        expect(wrapper).not.toBeNull();
        expect(wrapper?.className).toContain("[--mo-track-x:-2]");
    });
});
