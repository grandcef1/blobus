import { BASE_SCALE, GAZE, SQUASH } from "./tokens";
import type { Expects, TutorEvent } from "./contract";

export type StageState =
    | "idle"
    | "listening"
    | "thinking"
    | "speaking"
    | "praised"
    | "correcting"
    | "concerned"
    | "paused"
    | "wrong"
    | "surprised"
    | "greeting"
    | "wrap"
    | "mad";

// ARCHITECT: одноразовая реакция сцены: состояние, которое живёт один ход и потому приходит транзиентом, а не
// остаётся состоянием сервера. `mad` отдельным событием не приходит — им читается модерация (paused).
export type TransientState =
    "praised" | "correcting" | "concerned" | "wrong" | "surprised" | "greeting" | "wrap" | "mad";

export type StagePhase = "idle" | "awaiting_user" | "request" | "playing";

export type OneShot = "nod" | "tiltRight" | "tiltLeft" | null;

export interface ActiveCard {
    readonly kind: "choice" | "gap" | "order";
    readonly viewport: "desktop" | "mobile";
}

export interface PoseInput {
    readonly event: TutorEvent;
    readonly expects: Expects;
    readonly activeCard: ActiveCard | null;
    readonly phase: StagePhase;
    readonly isRecording: boolean;
    readonly isComposing: boolean;
    readonly audioPlaying: boolean;
    readonly audioLevel: number;
    readonly transient: TransientState | null;
    readonly reducedMotion: boolean;
    readonly visible: boolean;
}

export interface PoseOutput {
    readonly state: StageState;
    readonly gaze: { readonly x: number; readonly y: number };
    readonly scale: number;
    readonly breathing: boolean;
    readonly rings: "off" | "listening" | "thinking";
    readonly oneShot: OneShot;
    readonly motionEnabled: boolean;
}

function resolvePriorityState(input: PoseInput): StageState {
    if (input.event === "moderation") return "paused";
    if (input.phase === "request") return "thinking";
    if (input.audioPlaying) return "speaking";
    if (
        input.isRecording ||
        input.isComposing ||
        (input.expects !== "none" && input.phase === "awaiting_user")
    )
        return "listening";
    if (input.transient !== null) return input.transient;
    return "idle";
}

function resolveGaze(state: StageState, activeCard: ActiveCard | null): { x: number; y: number } {
    if (state === "thinking") return GAZE.thinking;
    if (state === "paused") return GAZE.paused;
    if (activeCard !== null) {
        return activeCard.viewport === "desktop" ? GAZE.cardDesktop : GAZE.cardMobile;
    }
    return GAZE.listening;
}

function resolveOneShot(state: StageState, previous: StageState | null): OneShot {
    if (state === "praised" && previous !== "praised") return "nod";
    if (state === "correcting" && previous !== "correcting") return "tiltRight";
    if (state === "concerned" && previous !== "concerned") return "tiltLeft";
    // ARCHITECT: раскрытие ответа и приветствие согласием головы не спорят с позой, а промах спорит:
    // он читается наклоном в сторону, а mad остаётся без одноразовой реакции (за неё отвечает поза).
    if (state === "surprised" && previous !== "surprised") return "nod";
    if (state === "greeting" && previous !== "greeting") return "nod";
    if (state === "wrap" && previous !== "wrap") return "nod";
    if (state === "wrong" && previous !== "wrong") return "tiltLeft";
    return null;
}

export function resolveStagePose(input: PoseInput, previousState?: StageState): PoseOutput {
    const state = resolvePriorityState(input);
    const motionEnabled = !input.reducedMotion && input.visible;
    const gaze = resolveGaze(state, input.activeCard);
    let scale = BASE_SCALE[state];

    if (state === "speaking" && motionEnabled) {
        scale *= 1 + SQUASH.amplitude * input.audioLevel;
    }

    const breathing = motionEnabled && (state === "idle" || state === "listening");
    const rings: PoseOutput["rings"] =
        state === "thinking" ? "thinking" : state === "listening" ? "listening" : "off";

    const oneShot = motionEnabled ? resolveOneShot(state, previousState ?? null) : null;

    return {
        state,
        gaze,
        scale,
        breathing,
        rings,
        oneShot,
        motionEnabled,
    };
}
