import { describe, expect, it } from "vitest";
import { smug } from "blobatar/expression";

import { GAZE, WAVE } from "./tokens";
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

    // ARCHITECT: разбор правила читается знающим объяснением, а не нейтральным покоем (§ ТЗ-26).
    it("correcting читается как знающий разбор", () => {
        const visuals = resolveTutorVisuals({ pose: pose("correcting"), reducedMotion: false });
        expect(visuals.expression).toBe(smug);
    });

    it("разные направления взгляда дают разные классы", () => {
        const forward = resolveTutorVisuals({ pose: pose("idle"), reducedMotion: false });
        const aside = resolveTutorVisuals({
            pose: pose("paused", { gaze: GAZE.paused }),
            reducedMotion: false,
        });

        expect(forward.gazeClass).not.toBe(aside.gazeClass);
        expect(aside.gazeClass).toContain("[--mo-track-x:-5]");
        expect(aside.gazeClass).toContain("[--mo-track-y:-2]");
    });

    it("амплитуда взгляда думания не выходит за две единицы", () => {
        expect(Math.abs(GAZE.thinking.x)).toBeLessThanOrEqual(2);
        expect(Math.abs(GAZE.thinking.y)).toBeLessThanOrEqual(2);
    });

    it("волна дышит в покое и расходится в thinking, числа из токенов", () => {
        expect(WAVE.restScale).toBeLessThan(WAVE.breathScale);
        expect(WAVE.restOpacityMin).toBeLessThan(WAVE.restOpacityMax);
        expect(WAVE.restOpacityMax).toBeLessThan(WAVE.listenOpacityMax);
        expect(WAVE.travelFrom).toBeLessThan(WAVE.travelTo);
        expect(WAVE.travelOpacity).toBeLessThanOrEqual(0.16);
        expect(WAVE.fadeMs).toBeLessThanOrEqual(300);
    });

    it("автономной анимации нет: animate hover вместо always", () => {
        const visuals = resolveTutorVisuals({ pose: pose("idle"), reducedMotion: false });
        expect(visuals.animate).toBe("hover");
    });

    it("индикатора ожидания в визуале нет", () => {
        for (const state of STATES) {
            const visuals = resolveTutorVisuals({ pose: pose(state), reducedMotion: false });
            expect("waiting" in visuals).toBe(false);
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
