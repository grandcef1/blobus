import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
    happy,
    idle,
    mad,
    poseVars,
    sad,
    smug,
    surprised,
    thinking,
    unsure,
} from "blobatar/expression";
import type { Expression } from "blobatar/expression";

import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { TutorPresence } from "@/components/lesson-stage/TutorPresence";
import type { PoseOutput, StageState } from "@/lib/lesson-stage/pose";
import { SQUINT } from "@/lib/lesson-stage/tokens";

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
    "wrong",
    "surprised",
    "greeting",
    "wrap",
    "mad",
];

/** Карта чтения хода: состояние сцены -> выражение репетитора (см. tutorVisuals). */
const EXPRESSION_BY_STATE: ReadonlyArray<readonly [StageState, Expression]> = [
    ["idle", idle],
    ["listening", idle],
    ["thinking", thinking],
    ["speaking", idle],
    ["praised", happy],
    ["correcting", smug],
    ["concerned", sad],
    ["paused", mad],
    ["wrong", unsure],
    ["surprised", surprised],
    ["greeting", happy],
    ["wrap", smug],
    ["mad", mad],
];

// ARCHITECT: поза выражения приходит из пакета каналами `--mo-*` в inline-переменных корневого svg
// блобатара. Читаем каналы у самого пакета (`idle.p` — тождественная поза со всеми каналами), поэтому
// числа позы тест не переписывает: расходится — падает.
const CHANNELS = Object.keys(idle.p).map((channel) => `--mo-${channel}`);

/** Обёртка взгляда: единственная, кто несёт --mo-track-* и прищур состояния. */
function gazeWrapper(container: HTMLElement): Element | null {
    return container.querySelector('[class*="--mo-track-x"]');
}

function poseOf(container: HTMLElement): Record<string, string> {
    const svg = container.querySelector<SVGSVGElement>('[data-testid="reaction-layer"] svg');
    const pose: Record<string, string> = {};

    for (const channel of CHANNELS) {
        const value = svg?.style.getPropertyValue(channel) ?? "";

        if (value !== "") pose[channel] = value;
    }

    return pose;
}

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
    it("строит единую наружную обводку из альфа-канала силуэта", () => {
        const { getByTestId } = render(
            <TutorPresence tutor={TUTOR} pose={pose("idle")} reducedMotion visible />
        );
        const wave = getByTestId("presence-wave");
        expect(wave.querySelector("feMorphology")).toHaveAttribute("in", "SourceAlpha");
        expect(wave.querySelector("feMorphology")).toHaveAttribute("operator", "dilate");
        expect(wave.querySelector('feComposite[operator="out"]')).toHaveAttribute(
            "in2",
            "SourceAlpha"
        );
        expect(wave.querySelector("foreignObject")).toHaveAttribute("filter");
        expect(wave.querySelector(".presence-echo")).toBeNull();
    });

    it("рендерится в каждом состоянии сцены", () => {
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

        const wrapper = gazeWrapper(container);
        expect(wrapper).not.toBeNull();
        expect(wrapper?.className).toContain("[--mo-track-x:-2]");
    });

    it("thinking прищуривает глаза, а другой ход их не трогает", () => {
        const squinting = render(
            <TutorPresence tutor={TUTOR} pose={pose("thinking")} reducedMotion={false} visible />
        );
        const wrapper = gazeWrapper(squinting.container);

        expect(wrapper?.className).toContain(`[transform:scaleY(${SQUINT.scaleY})]`);
        expect(wrapper?.className).toContain("[transform-box:fill-box]");
        expect(wrapper?.className).toContain("[transform-origin:center]");
        expect(wrapper?.className).toContain(`duration-${SQUINT.durationMs}`);

        const praised = render(
            <TutorPresence tutor={TUTOR} pose={pose("praised")} reducedMotion={false} visible />
        );

        expect(gazeWrapper(praised.container)?.className).not.toContain("scaleY(");
    });

    it("reducedMotion оставляет прищур без перехода", () => {
        const { container } = render(
            <TutorPresence tutor={TUTOR} pose={pose("thinking")} reducedMotion visible />
        );
        const wrapper = gazeWrapper(container);

        expect(wrapper?.className).toContain(`[transform:scaleY(${SQUINT.scaleY})]`);
        expect(wrapper?.className).not.toContain("transition-transform");
    });

    it("каждое состояние несёт свою позу выражения", () => {
        for (const [state, expression] of EXPRESSION_BY_STATE) {
            const { container, unmount } = render(
                <TutorPresence tutor={TUTOR} pose={pose(state)} reducedMotion={false} visible />
            );

            expect(poseOf(container), `${state} читается не своей позой`).toEqual(
                poseVars(expression.p)
            );
            unmount();
        }
    });
});
