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
    wrong: 1,
    surprised: 1.04,
    greeting: 1.02,
    wrap: 1,
    mad: 1,
} as const;

export const BREATHING = {
    amplitude: 0.015,
    periodMs: 4000,
} as const;

// ARCHITECT: прищур — состояние, а не декоративная анимация: сжатие группы глаз по Y и морф этого сжатия.
// Числа обязаны совпадать с классами TutorPresence (класс Tailwind не собирается из переменной),
// связь держит тест TutorPresence.test.tsx.
export const SQUINT = {
    scaleY: 0.55,
    durationMs: 200,
} as const;

export const SQUASH = {
    amplitude: 0.015,
} as const;

export const GAZE = {
    listening: { x: 0, y: 0 },
    speaking: { x: 0, y: 0 },
    // ARCHITECT: думание несёт волна-контур, глаза не блуждают: взгляд в покое.
    thinking: { x: 0, y: 0 },
    cardDesktop: { x: 4, y: 1 },
    cardMobile: { x: 0, y: 3 },
    correcting: { x: 4, y: 1 },
    concerned: { x: 4, y: 1 },
    paused: { x: -5, y: -2 },
} as const;

// ARCHITECT: одна волна-контур силуэта репетитора вместо колец. В покое и в listening контур дышит
// (scale 1.10↔1.13 за 4 s, opacity 0.04↔0.07/0.08 за 2.6 s — периоды разные, чтобы симметричные фазы не
// совпадали), в thinking расходится от 1.0 до 1.35 и гаснет за 1.8 s. Значения — единственный источник;
// компонент волны их не хардкодит.
export const WAVE = {
    restScale: 1.1,
    breathScale: 1.13,
    restOpacityMin: 0.04,
    restOpacityMax: 0.07,
    listenOpacityMax: 0.08,
    travelFrom: 1.0,
    travelTo: 1.35,
    travelOpacity: 0.16,
    travelMs: 1800,
    breathMs: 4000,
    opacityMs: 2600,
    fadeMs: 240,
} as const;

export const REACTIONS = {
    nodPx: 6,
    tiltDeg: 2,
} as const;

export const SIZES = {
    characterNoCards: "min(56vh, 520px)",
    characterWithCards: "min(42vh, 400px)",
    mobileCharacter: "36dvh",
    mobilePanelMax: "46dvh",
    keyboardRow: 64,
} as const;

export const BREAKPOINT = {
    desktop: 1024,
} as const;

// ARCHITECT: авто-скролл сцены: пока ученик читает выше, сцена стоит на месте; после паузы тишины управление
// возвращается. Порог и пауза — единственный источник, компонент их не хардкодит.
export const SCROLL = {
    /** Скролл вверх на это число px и больше считается чтением истории. */
    readUpDeltaPx: 4,
    /** Пауза тишины после ручного скролла, по истечении которой авто-скролл снова активен, ms. */
    readIdleMs: 1500,
} as const;
