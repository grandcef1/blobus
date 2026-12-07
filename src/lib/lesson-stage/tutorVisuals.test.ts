import { describe, expect, it } from "vitest";
import { idle } from "blobatar/expression";

import { BLOBATAR_EXPRESSIONS, resolveTutorVisuals } from "./tutorVisuals";
import type { PoseOutput, StageState } from "./pose";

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

describe("resolveTutorVisuals", () => {
    it("каждое состояние даёт выражение из списка пакета", () => {
        for (const state of STATES) {
            const visuals = resolveTutorVisuals({ pose: pose(state), reducedMotion: false });
            expect(BLOBATAR_EXPRESSIONS).toContain(visuals.expression);
        }
    });

    it("correcting читается как нейтральный idle", () => {
        const visuals = resolveTutorVisuals({ pose: pose("correcting"), reducedMotion: false });
        expect(visuals.expression).toBe(idle);
    });

    it("разные направления взгляда дают разные классы", () => {
        const forward = resolveTutorVisuals({ pose: pose("idle"), reducedMotion: false });
        const aside = resolveTutorVisuals({
            pose: pose("thinking", { gaze: { x: -3, y: -4 } }),
            reducedMotion: false,
        });

        expect(forward.gazeClass).not.toBe(aside.gazeClass);
        expect(aside.gazeClass).toContain("[--mo-track-x:-3]");
        expect(aside.gazeClass).toContain("[--mo-track-y:-4]");
    });

    it("reducedMotion гасит движение", () => {
        const visuals = resolveTutorVisuals({
            pose: pose("thinking", { breathing: true, rings: "thinking", oneShot: "tiltRight" }),
            reducedMotion: true,
        });

        expect(visuals.animate).toBe(false);
        expect(visuals.breathing).toBe(false);
        expect(visuals.rings).toBe("static");
        expect(visuals.oneShot).toBeNull();
    });

    it("тот же вход даёт тот же выход", () => {
        const a = resolveTutorVisuals({
            pose: pose("praised", { rings: "listening" }),
            reducedMotion: false,
        });
        const b = resolveTutorVisuals({
            pose: pose("praised", { rings: "listening" }),
            reducedMotion: false,
        });

        expect(a).toStrictEqual(b);
    });
});
