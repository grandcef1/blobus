// ARCHITECT: единый источник числовых констант сцены. Изменения только здесь —
// компоненты читают токены, значения не хардкодятся.

export const DURATIONS = {
    sceneTransition: 320,
    cardEnter: 280,
    cardClose: 220,
    underline: 200,
    nod: 260,
    gaze: 180,
} as const;

export const EASE = {
    sceneShift: [0.22, 1, 0.36, 1] as const,
} as const;

export const BASE_SCALE = {
    idle: 1,
    listening: 1.02,
    thinking: 0.98,
    speaking: 1,
    praised: 1.03,
    correcting: 0.99,
    concerned: 0.97,
    paused: 0.94,
} as const;

export const BREATHING = {
    amplitude: 0.015,
    periodMs: 4000,
} as const;

export const SQUASH = {
    amplitude: 0.015,
} as const;

export const GAZE = {
    listening: { x: 0, y: 0 },
    speaking: { x: 0, y: 0 },
    thinking: { x: -3, y: -4 },
    cardDesktop: { x: 4, y: 1 },
    cardMobile: { x: 0, y: 3 },
    correcting: { x: 4, y: 1 },
    concerned: { x: 4, y: 1 },
    paused: { x: -5, y: -2 },
} as const;

export const RINGS = {
    radii: [1.15, 1.35, 1.6] as const,
    opacityMin: 0.04,
    opacityMax: 0.1,
    listeningOpacity: 0.05,
    tilt: [-4, 0, 4] as const,
    rotationDuration: [60, 90, 120] as const,
    pulseScale: 1.03,
    pulseDuration: 6000,
} as const;

export const SIZES = {
    characterNoCards: "min(46vh, 420px)",
    characterWithCards: "min(34vh, 300px)",
    mobileCharacter: "32dvh",
    mobilePanelMax: "46dvh",
    keyboardRow: 64,
} as const;

export const BREAKPOINT = {
    desktop: 1024,
} as const;
