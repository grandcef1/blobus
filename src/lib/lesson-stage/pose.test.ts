import { describe, expect, it } from "vitest";
import { resolveStagePose } from "./pose";
import type { PoseInput } from "./pose";

const base: PoseInput = {
    event: "task",
    expects: "text",
    activeCard: null,
    phase: "idle",
    isRecording: false,
    isComposing: false,
    audioPlaying: false,
    audioLevel: 0,
    transient: null,
    reducedMotion: false,
    visible: true,
};

describe("resolveStagePose", () => {
    it("idle when nothing special", () => {
        const pose = resolveStagePose(base);
        expect(pose.state).toBe("idle");
        expect(pose.gaze.x).toBe(0);
        expect(pose.gaze.y).toBe(0);
        expect(pose.scale).toBe(1);
        expect(pose.breathing).toBe(true);
        expect(pose.rings).toBe("off");
        expect(pose.oneShot).toBeNull();
        expect(pose.motionEnabled).toBe(true);
    });

    it("listening when awaiting text input", () => {
        const pose = resolveStagePose({ ...base, phase: "awaiting_user", expects: "text" });
        expect(pose.state).toBe("listening");
        expect(pose.gaze.x).toBe(0);
        expect(pose.gaze.y).toBe(0);
        expect(pose.breathing).toBe(true);
        expect(pose.rings).toBe("listening");
    });

    it("listening when isRecording", () => {
        const pose = resolveStagePose({ ...base, isRecording: true });
        expect(pose.state).toBe("listening");
    });

    it("listening when isComposing", () => {
        const pose = resolveStagePose({ ...base, isComposing: true });
        expect(pose.state).toBe("listening");
    });

    it("listening when expects voice in awaiting_user", () => {
        const pose = resolveStagePose({ ...base, phase: "awaiting_user", expects: "voice" });
        expect(pose.state).toBe("listening");
    });

    it("thinking during request phase", () => {
        const pose = resolveStagePose({ ...base, phase: "request" });
        expect(pose.state).toBe("thinking");
        expect(pose.gaze.x).toBe(0);
        expect(pose.gaze.y).toBe(0);
        expect(pose.rings).toBe("thinking");
        expect(pose.breathing).toBe(false);
    });

    it("speaking when audioPlaying", () => {
        const pose = resolveStagePose({ ...base, audioPlaying: true, audioLevel: 0.5 });
        expect(pose.state).toBe("speaking");
        expect(pose.scale).toBeCloseTo(1 + 0.015 * 0.5, 5);
        expect(pose.breathing).toBe(false);
    });

    it("paused when moderation event", () => {
        const pose = resolveStagePose({ ...base, event: "moderation" });
        expect(pose.state).toBe("paused");
        expect(pose.gaze.x).toBe(-5);
        expect(pose.gaze.y).toBe(-2);
    });

    it("transient praised overrides idle", () => {
        const pose = resolveStagePose({ ...base, transient: "praised" });
        expect(pose.state).toBe("praised");
        expect(pose.oneShot).toBe("nod");
        expect(pose.scale).toBe(1.03);
    });

    it("transient correcting overrides idle", () => {
        const pose = resolveStagePose({ ...base, transient: "correcting" });
        expect(pose.state).toBe("correcting");
        expect(pose.oneShot).toBe("tiltRight");
    });

    it("transient concerned overrides idle", () => {
        const pose = resolveStagePose({ ...base, transient: "concerned" });
        expect(pose.state).toBe("concerned");
        expect(pose.oneShot).toBe("tiltLeft");
    });

    it("transient wrong overrides idle and tilts left", () => {
        const pose = resolveStagePose({ ...base, transient: "wrong" });
        expect(pose.state).toBe("wrong");
        expect(pose.oneShot).toBe("tiltLeft");
        expect(pose.scale).toBe(1);
    });

    it("transient surprised nods", () => {
        const pose = resolveStagePose({ ...base, transient: "surprised" });
        expect(pose.state).toBe("surprised");
        expect(pose.oneShot).toBe("nod");
        expect(pose.scale).toBe(1.04);
    });

    it("transient greeting and wrap nod", () => {
        expect(resolveStagePose({ ...base, transient: "greeting" }).oneShot).toBe("nod");
        expect(resolveStagePose({ ...base, transient: "wrap" }).oneShot).toBe("nod");
    });

    it("transient mad stays a pose without a one-shot", () => {
        const pose = resolveStagePose({ ...base, transient: "mad" });
        expect(pose.state).toBe("mad");
        expect(pose.oneShot).toBeNull();
    });

    it("gaze on active card desktop", () => {
        const pose = resolveStagePose({
            ...base,
            phase: "awaiting_user",
            expects: "choice",
            activeCard: { kind: "choice", viewport: "desktop" },
        });
        expect(pose.state).toBe("listening");
        expect(pose.gaze.x).toBe(4);
        expect(pose.gaze.y).toBe(1);
    });

    it("gaze on active card mobile", () => {
        const pose = resolveStagePose({
            ...base,
            phase: "awaiting_user",
            expects: "choice",
            activeCard: { kind: "choice", viewport: "mobile" },
        });
        expect(pose.state).toBe("listening");
        expect(pose.gaze.x).toBe(0);
        expect(pose.gaze.y).toBe(3);
    });

    it("squash only in speaking", () => {
        const idlePose = resolveStagePose(base);
        expect(idlePose.scale).toBe(1);

        const listeningPose = resolveStagePose({
            ...base,
            phase: "awaiting_user",
            expects: "text",
        });
        expect(listeningPose.scale).toBe(1.02);

        const thinkingPose = resolveStagePose({ ...base, phase: "request", audioPlaying: true });
        expect(thinkingPose.state).toBe("thinking");
        expect(thinkingPose.scale).toBe(0.98);
    });

    it("no motion when reducedMotion", () => {
        const pose = resolveStagePose({ ...base, reducedMotion: true });
        expect(pose.motionEnabled).toBe(false);
        expect(pose.breathing).toBe(false);
        expect(pose.oneShot).toBeNull();
    });

    it("no motion when not visible", () => {
        const pose = resolveStagePose({ ...base, visible: false });
        expect(pose.motionEnabled).toBe(false);
        expect(pose.breathing).toBe(false);
        expect(pose.oneShot).toBeNull();
    });

    it("deterministic: same input gives same output", () => {
        const a = resolveStagePose(base);
        const b = resolveStagePose(base);
        expect(a).toStrictEqual(b);
    });

    it("deterministic with previous state", () => {
        const first = resolveStagePose({ ...base, transient: "praised" });
        expect(first.oneShot).toBe("nod");
        const second = resolveStagePose({ ...base, transient: "praised" }, first.state);
        expect(second.oneShot).toBeNull();
    });
});
