import type { StageTurnDto } from "./contract";

// ARCHITECT: детерминированные фикстуры для всех перечислений контракта.
// Учебный контент на английском, объяснения на русском. Без новых i18n-ключей.

const tutor = { id: "miya", name: "Мия" };

const baseProgress = {
    goal: "Practice past simple",
    rule: "past_simple",
    completion: 0.35,
    wordsLearned: 2,
    messagesLeft: 12,
};

function cardId(kind: string, index: number): string {
    return `${kind}-${index}`;
}

export const MOCK_TURN_IDLE: StageTurnDto = {
    turnId: "turn-idle-1",
    tutor,
    tutorLine: "Take your time.",
    tutorEvent: "idle",
    studentAnnotation: null,
    cards: [],
    expects: "none",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_GREETING: StageTurnDto = {
    turnId: "turn-greeting-1",
    tutor,
    tutorLine: "Hello! I am Miya, your tutor.",
    tutorEvent: "greeting",
    studentAnnotation: null,
    cards: [],
    expects: "text",
    progress: { ...baseProgress, completion: 0 },
    wrap: null,
    audio: { url: "/audio/greeting.mp3", voiceId: "miya-v1" },
    notices: [],
};

export const MOCK_TURN_TASK: StageTurnDto = {
    turnId: "turn-task-1",
    tutor,
    tutorLine: "Fill in the gap.",
    tutorEvent: "task",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("quiz", 1),
            kind: "quiz",
            active: true,
            resolved: false,
            payload: {
                kind: "gap-fill",
                prompt: "Yesterday I ___ to the store.",
                gaps: ["went"],
                translation: "Вчера я пошёл в магазин.",
            },
        },
    ],
    expects: "gap",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_PRAISE: StageTurnDto = {
    turnId: "turn-praise-1",
    tutor,
    tutorLine: "Exactly right.",
    tutorEvent: "praise",
    studentAnnotation: null,
    cards: [],
    expects: "text",
    progress: { ...baseProgress, completion: 0.5 },
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_CORRECTION: StageTurnDto = {
    turnId: "turn-correction-1",
    tutor,
    tutorLine: "Pay attention to the verb form.",
    tutorEvent: "correction",
    studentAnnotation: {
        text: "I goed to school yesterday.",
        spans: [
            { start: 2, end: 6, correctionId: "c1" },
            { start: 7, end: 11, correctionId: "c2" },
        ],
    },
    cards: [
        {
            id: cardId("correction", 1),
            kind: "correction",
            active: true,
            resolved: false,
            payload: {
                original: "goed",
                corrected: "went",
                explanation: "Неправильный глагол: go → went.",
                ruleId: "past_simple",
            },
        },
    ],
    expects: "text",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_REVEAL: StageTurnDto = {
    turnId: "turn-reveal-1",
    tutor,
    tutorLine: "The correct answer is 'went'.",
    tutorEvent: "reveal",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("word", 1),
            kind: "word",
            active: true,
            resolved: true,
            payload: {
                term: "go",
                meaning: "идти, ездить",
                example: "I go to work every day.",
            },
        },
    ],
    expects: "none",
    progress: { ...baseProgress, completion: 0.65 },
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_MODERATION: StageTurnDto = {
    turnId: "turn-moderation-1",
    tutor,
    tutorLine: "Let's stay on topic.",
    tutorEvent: "moderation",
    studentAnnotation: null,
    cards: [],
    expects: "text",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [{ kind: "timeout", text: "Пауза 120 секунд." }],
};

export const MOCK_TURN_WRAP_OFFER: StageTurnDto = {
    turnId: "turn-wrap-offer-1",
    tutor,
    tutorLine: "Great progress today.",
    tutorEvent: "wrap",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("wrap", 1),
            kind: "wrap",
            active: true,
            resolved: false,
            payload: {
                lines: ["You completed 3 of 5 skills."],
                nextTopic: "Present Perfect",
            },
        },
    ],
    expects: "none",
    progress: { ...baseProgress, completion: 0.8 },
    wrap: { kind: "offer", lines: ["You completed 3 of 5 skills."], nextTopic: "Present Perfect" },
    audio: null,
    notices: [],
};

export const MOCK_TURN_WRAP_TERMINAL: StageTurnDto = {
    turnId: "turn-wrap-terminal-1",
    tutor,
    tutorLine: "Lesson complete.",
    tutorEvent: "wrap",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("wrap", 2),
            kind: "wrap",
            active: true,
            resolved: true,
            payload: {
                lines: ["Lesson finished: Past Simple."],
                nextTopic: null,
            },
        },
    ],
    expects: "none",
    progress: { ...baseProgress, completion: 1, messagesLeft: null },
    wrap: { kind: "terminal", lines: ["Lesson finished: Past Simple."], nextTopic: null },
    audio: null,
    notices: [{ kind: "quota_reset", text: "Daily quota refreshed." }],
};

export const MOCK_TURN_HINT: StageTurnDto = {
    turnId: "turn-hint-1",
    tutor,
    tutorLine: "Think about the auxiliary verb.",
    tutorEvent: "hint",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("rule", 1),
            kind: "rule",
            active: true,
            resolved: false,
            payload: {
                title: "Past Simple",
                body: "Для правильных глаголов добавьте -ed. Для неправильных — форму из таблицы.",
            },
        },
    ],
    expects: "choice",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [{ kind: "error", text: "Connection unstable." }],
};

export const MOCK_TURN_CHOICE: StageTurnDto = {
    turnId: "turn-choice-1",
    tutor,
    tutorLine: "Choose the correct form.",
    tutorEvent: "task",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("quiz", 2),
            kind: "quiz",
            active: true,
            resolved: false,
            payload: {
                kind: "choice",
                prompt: "Which is correct?",
                options: [
                    { id: "a", text: "I goed" },
                    { id: "b", text: "I went" },
                ],
                translation: "Какая форма верна?",
            },
        },
    ],
    expects: "choice",
    progress: baseProgress,
    wrap: null,
    audio: { url: "/audio/task.mp3", voiceId: "miya-v1" },
    notices: [],
};

export const MOCK_TURN_WORD_ORDER: StageTurnDto = {
    turnId: "turn-word-order-1",
    tutor,
    tutorLine: "Put the words in order.",
    tutorEvent: "task",
    studentAnnotation: null,
    cards: [
        {
            id: cardId("quiz", 3),
            kind: "quiz",
            active: true,
            resolved: false,
            payload: {
                kind: "word-order",
                prompt: "Arrange the sentence.",
                tokens: ["yesterday", "to", "the", "store", "went", "I"],
                translation: "Составь предложение.",
            },
        },
    ],
    expects: "order",
    progress: baseProgress,
    wrap: null,
    audio: null,
    notices: [],
};

export const MOCK_TURN_ALL_EVENTS: StageTurnDto[] = [
    MOCK_TURN_IDLE,
    MOCK_TURN_GREETING,
    MOCK_TURN_TASK,
    MOCK_TURN_PRAISE,
    MOCK_TURN_CORRECTION,
    MOCK_TURN_REVEAL,
    MOCK_TURN_MODERATION,
    MOCK_TURN_WRAP_OFFER,
    MOCK_TURN_WRAP_TERMINAL,
    MOCK_TURN_HINT,
    MOCK_TURN_CHOICE,
    MOCK_TURN_WORD_ORDER,
];
