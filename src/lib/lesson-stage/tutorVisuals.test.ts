import { describe, expect, it } from "vitest";
import { idle } from "blobatar/expression";

import { GAZE, RINGS } from "./tokens";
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
            pose: pose("thinking", { gaze: GAZE.thinking }),
            reducedMotion: false,
        });

        expect(forward.gazeClass).not.toBe(aside.gazeClass);
        expect(aside.gazeClass).toContain("[--mo-track-x:-2]");
        expect(aside.gazeClass).toContain("[--mo-track-y:-2]");
    });

    it("амплитуда взгляда думания не выходит за две единицы", () => {
        expect(Math.abs(GAZE.thinking.x)).toBeLessThanOrEqual(2);
        expect(Math.abs(GAZE.thinking.y)).toBeLessThanOrEqual(2);
    });

    it("радиусы колец растут от персонажа и берутся из токенов", () => {
        expect(RINGS.radii).toHaveLength(3);
        expect(RINGS.radii[0]).toBeLessThan(RINGS.radii[1]);
        expect(RINGS.radii[1]).toBeLessThan(RINGS.radii[2]);
        expect(RINGS.opacityMax).toBeLessThanOrEqual(0.18);
    });

    it("индикатор ожидания есть только у состояния запроса", () => {
        for (const state of STATES) {
            const visuals = resolveTutorVisuals({ pose: pose(state), reducedMotion: false });
            expect(visuals.waiting).toBe(state === "thinking");
        }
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
        expect(visuals.waiting).toBe(false);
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
