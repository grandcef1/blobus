// ARCHITECT: единый источник числовых констант сцены. Изменения только здесь —
// компоненты читают токены, значения не хардкодятся.

export const DURATIONS = {
    sceneTransition: 320,
    cardEnter: 280,
    cardClose: 220,
    underline: 200,
    nod: 260,
    tilt: 240,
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
    // ARCHITECT: амплитуда «думания» вдвое меньше прежней (было -3/-4): спокойный жест, не блуждание.
    thinking: { x: -2, y: -2 },
    cardDesktop: { x: 4, y: 1 },
    cardMobile: { x: 0, y: 3 },
    correcting: { x: 4, y: 1 },
    concerned: { x: 4, y: 1 },
    paused: { x: -5, y: -2 },
} as const;

export const RINGS = {
    // ARCHITECT: радиусы от размера персонажа; кольца почти круглые (лёгкое сжатие по y — squashY).
    radii: [1.18, 1.38, 1.62] as const,
    borderPx: 2,
    // ARCHITECT: эффективная прозрачность белой границы: 0.10 в покое, 0.18 в пике (исключение сцены в правилах).
    opacityMin: 0.1,
    opacityMax: 0.18,
    // ARCHITECT: в listening кольца вдвое тише и их два.
    listeningScale: 0.5,
    squashY: 0.9,
    // ARCHITECT: встречный поворот колец: секунды на цикл, знак чередуется по индексу.
    rotationDuration: [60, 90, 120] as const,
    pulseScale: 1.03,
    pulseDuration: 6000,
    delayStepMs: 2000,
    fadeMs: 240,
} as const;

export const WAITING_DOTS = {
    count: 3,
    stepMs: 200,
    sizePx: 4,
    opacity: 0.5,
} as const;

export const REACTIONS = {
    nodPx: 6,
    tiltDeg: 2,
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
