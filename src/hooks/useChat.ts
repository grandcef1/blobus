// ARCHITECT: чат-хук по образцу read-хуков (useSessions/useVocabulary): union mock/real по USE_MOCKS. Мок-ветка
// работает на общем мок-хранилище сессий и сохраняет прежнее поведение, real-ветка читает SSE POST /api/chat.
// ARCHITECT: незавершённый ответ не сохраняется: обрыв, ошибка потока и лимит убирают реплику ассистента из
// ленты, а текст последнего сообщения остаётся в ref — кнопка повтора отправляет его снова. 401 отдаётся
// общему useAuthExpiry: один тост и один редирект на всю страницу.

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "@/api/client";
import {
    fetchChatHistory,
    sendMessage,
    sendQuizAnswer,
    startLesson as requestLessonStart,
    streamChatReply,
} from "@/api/chat";
import type {
    ChatCards,
    ChatHistory,
    ChatLessonBoundary,
    ChatLessonPlan,
    ChatOpening,
    ChatQuiz,
    ChatQuizState,
    ChatWordView,
} from "@/api/chat";
import { fetchSessionById } from "@/api/sessions";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useMockQuery } from "@/hooks/useMockQuery";
import { USE_MOCKS } from "@/lib/env";
import type { StageDto } from "@/lib/lesson-stage/contract";
import { buildInitialStage } from "@/lib/lesson-stage/initialStage";
import { toast } from "@/store/toast";
import type { EnhancedChatSession } from "@/types/session";

/** Сообщение ленты чата: реплика, карточки ответа и профиль голоса репетитора (у реплики ученика его нет). */
export interface ChatFeedMessage {
    readonly tutorId?: string | null;
    readonly id: string;
    readonly role: "user" | "assistant";
    readonly content: string;
    readonly cards: ChatCards | null;
    /** Профиль голоса из ответа модели: null — озвучки нет (старая запись или реплика ученика). */
    readonly voiceId: string | null;
    /** Задание хода отдельным блоком: рамка без перевода; null — задания в реплике нет (§ ТЗ-18). */
    readonly task: string | null;
    /** Перевод задания: null — перевода нет (§ ТЗ-18). */
    readonly taskTranslation: string | null;
    /** Время сообщения: лента собирает группы по отправителю и паузе до двух минут (§спец. 1). */
    readonly createdAt: number;
    /** Блок слов итогового хода: пусто — урок ещё идёт, список слов не раскрыт. */
    readonly words: readonly ChatWordView[];
    /** Карточка знакомства первого сообщения урока: null — пузырь или старая запись. */
    readonly opening?: ChatOpening | null;
    /**
     * id сохранённого сообщения: по нему уходит ответ на задание отдельным вызовом. null — задания в реплике
     * нет (реплика ученика или карточек сервер не прислал).
     */
    readonly serverId: string | null;
    /** Состояние задания: null — задания нет; ответ дан — карточка заблокирована (§спец. 9). */
    readonly quizState: ChatQuizState | null;
    /** Реплика пришла в этой сессии из потока, а не из истории: её печатают и озвучивают по-живому. */
    readonly live: boolean;
}

/** Причина, по которой ответ не пришёл: исчерпан дневной лимит или сорвался поток. */
export type ChatErrorKind = "limit" | "stream";

/** Исчерпанная грань квоты урока: 'daily' — лимит урока на сегодня, 'monthly' — лимит уроков месяца. */
export type LessonQuotaNotice = "daily" | "monthly";

interface ChatCommon {
    readonly tutorTheory?: ChatOpening["theory"];
    /** Идентификатор сообщения с активной задачей; null, когда задача закрыта. */
    readonly pendingMessageId: string | null;
    readonly isStreaming: boolean;
    readonly error: ChatErrorKind | null;
    readonly messagesRemaining: number | null;
    /** Остаток ходов урока: null — серверных данных нет (мок-лента или старый сервер). */
    readonly turnsLeft: number | null;
    /** Слова, употреблённые учеником сами: отдельный смысл от «показано»; null — данных нет. */
    readonly wordsProduced: number | null;
    /** Смена дня: остаток сообщений вырос относительно прошлого чтения; мок-лента — false. */
    readonly quotaResetNotice: boolean;
    /**
     * Исчерпанная квота урока: страница показывает тихую строку над композером со ссылкой на подписку, тоста
     * нет. null — строки нет; квота уроков приходит сервером (код LESSON_QUOTA*), клиент её не выводит.
     */
    readonly lessonQuota: LessonQuotaNotice | null;
    readonly send: (text: string) => void;
    /**
     * Ответ на задание: отдельный вызов /chat/quiz-answer. Верность считает сервер, а полученная вторая часть
     * хода встаёт в ленту — новых заданий до ответа не появляется (§спец. 2, 3).
     */
    readonly answerQuiz: (serverId: string, answer: string) => void;
    /** Повтор последнего сообщения: доступен после обрыва, ошибки потока и лимита. */
    readonly retry: () => void;
    /** Остановка генерации: прерванный ответ не сохраняется, тот же текст остаётся доступен для повтора. */
    readonly stop: () => void;
    /** Уроки сессии по возрастанию времени: по ним лента ставит разделители уроков. */
    readonly lessons: readonly ChatLessonBoundary[];
    /** Офер закрепления висит: последний урок достиг цели и ждёт нового урока, а не продления. */
    readonly wrapOffer: boolean;
    /** Последний урок закрыт: сервер новых ходов не принимает, композер не показывается. */
    readonly isLessonClosed: boolean;
    /** Новый урок в том же чате: доступен после закрытия урока или достигнутой цели. */
    readonly startLesson: () => void;
}

export interface MockChatResult extends ChatCommon {
    readonly kind: "mock";
    readonly isLoading: boolean;
    readonly session: EnhancedChatSession | null;
    /** Правки из настроек сессии возвращаются сюда: страница остаётся владельцем того, что видно. */
    readonly applySession: (session: EnhancedChatSession) => void;
    // ARCHITECT: поля ниже совпадают с real-веткой: мок-сцена отдаёт их из своих фикстур, поэтому страница
    // сцены работает и без сервера (локальная разработка и визуальная проверка).
    readonly messages: readonly ChatFeedMessage[];
    readonly plan: ChatLessonPlan | null;
    readonly stage: StageDto | null;
    readonly tutorLine: string;
    /** Задание последнего хода отдельным блоком: null — задания нет (§ ТЗ-18). */
    readonly tutorTask: string | null;
    /** Перевод задания последнего хода: null — перевода нет (§ ТЗ-18). */
    readonly tutorTaskTranslation: string | null;
    readonly cooldownUntil: string | null;
    readonly wordsIntroduced: number | null;
    readonly wordsTotal: number | null;
    readonly messagesLeft: number | null;
    readonly isAwaitingFollowUp: boolean;
    readonly reload: () => void;
}

export interface RealChatResult extends ChatCommon {
    readonly kind: "real";
    readonly messages: readonly ChatFeedMessage[];
    /** План урока: цель, правило и счётчики — карточка цели над лентой; null — плана ещё нет. */
    readonly plan: ChatLessonPlan | null;
    /** Сцена урока: серверный StageDto из done, иначе стартовый кадр; null — плана или приветствия нет. */
    readonly stage: StageDto | null;
    /** Реплика репетитора под персонажем: последний серверный текст ассистента, иначе первое задание урока. */
    readonly tutorLine: string;
    /** Задание последнего хода отдельным блоком: null — задания нет (§ ТЗ-18). */
    readonly tutorTask: string | null;
    /** Перевод задания последнего хода: null — перевода нет (§ ТЗ-18). */
    readonly tutorTaskTranslation: string | null;
    /** Пауза чата за грубость: ISO-время окончания; null — паузы нет. Считает сервер (§ ТЗ-8). */
    readonly cooldownUntil: string | null;
    /** Слова урока, уже показанные карточкой, и их общее число: числа серверные. */
    readonly wordsIntroduced: number | null;
    readonly wordsTotal: number | null;
    /** Остаток сообщений дня: null — лимита нет, счётчик не показывается. */
    readonly messagesLeft: number | null;
    /** Вторая часть хода в пути: индикатор набора встаёт в группу репетитора без аватара. */
    readonly isAwaitingFollowUp: boolean;
    /** true, пока история сессии в пути: ленте нужен скелетон, а не пустой экран. */
    readonly isLoading: boolean;
    /** Перечитать историю сессии: нужно после сброса, когда сервер вернул её к стартовому приветствию. */
    readonly reload: () => void;
}

export type ChatResult = MockChatResult | RealChatResult;

const NOOP = (): void => undefined;
const EMPTY_SESSION = null;

/** Пауза и счётчики шапки: числа серверные, клиент их не вычисляет. */
interface ChatHeaderState {
    readonly cooldownUntil: string | null;
    readonly wordsIntroduced: number | null;
    readonly wordsTotal: number | null;
    readonly wordsProduced: number | null;
    readonly turnsLeft: number | null;
    readonly messagesLeft: number | null;
}

/** Данных нет: старый сервер или пустая история — счётчики не показываются. */
const NO_HEADER: ChatHeaderState = {
    cooldownUntil: null,
    wordsIntroduced: null,
    wordsTotal: null,
    wordsProduced: null,
    turnsLeft: null,
    messagesLeft: null,
};

// ARCHITECT: пауза между двумя частями хода: разбор и следующая активность не должны появляться одним
// кадром — человек читает их по очереди. Ожидание прерывается тем же сигналом, что и поток (§16.7).
// ARCHITECT: 700 мс лежит в диапазоне 500-900 мс из спецификации, а потолок в 1.5 с не достигается никогда:
// длиннее пауза выглядела бы зависанием, и её проверяет тест.
export const FOLLOW_UP_PAUSE_MS = 700;

const QUIZ_EXPECTS = { choice: "choice", "gap-fill": "gap", "word-order": "order" } as const;

function updateQuizStage(
    stage: StageDto | null,
    answered: boolean,
    retryQuiz: ChatQuiz | null
): StageDto | null {
    if (stage === null || (!answered && retryQuiz === null)) return stage;
    if (!stage.cards.some((card) => card.kind === "quiz" && card.active)) return stage;

    return {
        ...stage,
        expects: retryQuiz === null ? "text" : QUIZ_EXPECTS[retryQuiz.type],
        cards: stage.cards.map((card) => {
            if (card.kind !== "quiz" || !card.active) return card;
            if (retryQuiz === null) return { ...card, active: false };

            return {
                kind: card.kind,
                id: card.id,
                active: true,
                quizType: retryQuiz.type,
                prompt: retryQuiz.prompt,
                translation: retryQuiz.translation ?? null,
                ...(retryQuiz.type === "choice" && { options: [...retryQuiz.options] }),
            };
        }),
    };
}

/** Грань исчерпанной квоты урока из кода конверта: null — код не про квоту урока. */
function lessonQuotaOf(error: unknown): LessonQuotaNotice | null {
    if (!(error instanceof ApiError)) return null;
    if (error.code === "LESSON_QUOTA_MONTHLY") return "monthly";
    if (error.code === "LESSON_QUOTA") return "daily";

    return null;
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        if (signal.aborted) {
            resolve();
            return;
        }

        const finish = (): void => {
            window.clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
        };
        const timer = window.setTimeout(finish, ms);

        signal.addEventListener("abort", finish, { once: true });
    });
}

// ARCHITECT: мок-сцена урока — четыре состояния (старт, исправление+задание, слово, итог) для локальной
// разработки и визуальной проверки. Форма карточек — как у серверного buildStage и message-payload.
export interface MockStageTurn {
    readonly stage: StageDto;
    readonly tutorLine: string;
    readonly cards: ChatCards | null;
    readonly words: readonly ChatWordView[];
    /** Задание хода отдельным блоком: рамка без перевода; не задано — задания нет (§ ТЗ-18). */
    readonly task?: string | null;
    /** Перевод задания: не задано — перевода нет (§ ТЗ-18). */
    readonly taskTranslation?: string | null;
    readonly terminal: boolean;
    readonly userText: string | null;
    /** Ответ в пути: сцена показывает состояние запроса (thinking) с волной-контуром. */
    readonly streaming?: boolean;
    /** Состояние задания хода: не задано — задания нет или ответ ещё не дан (§ ТЗ-20). */
    readonly quizState?: ChatQuizState | null;
}

const MOCK_PROGRESS = {
    goal: "speak about your day in three connected sentences",
    rule: "Past Simple for finished actions",
} as const;

export const MOCK_STAGE_TURNS: readonly MockStageTurn[] = [
    {
        stage: {
            tutorEvent: "greeting",
            expects: "text",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0,
                wordsLearned: 0,
                messagesLeft: 20,
            },
            cards: [],
            annotation: null,
        },
        tutorLine: "Hi! I am Miya, your tutor. Tell me about your usual morning in two sentences.",
        cards: null,
        words: [],
        terminal: false,
        userText: null,
    },
    {
        stage: {
            tutorEvent: "correction",
            expects: "gap",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.34,
                wordsLearned: 1,
                messagesLeft: 19,
            },
            cards: [
                {
                    kind: "correction",
                    id: "c0",
                    active: false,
                    fragment: "goed",
                    rule: "go → went",
                    examples: ["I went to school yesterday."],
                },
                {
                    kind: "quiz",
                    id: "quiz",
                    active: true,
                    quizType: "gap-fill",
                    prompt: "Yesterday I ___ to the store.",
                    translation: null,
                },
            ],
            annotation: {
                text: "Yesterday I goed to the store.",
                spans: [{ fragment: "goed", correctionId: "c0", start: 12, end: 16 }],
            },
        },
        tutorLine: "Almost. Look at the verb form and fill the gap.",
        cards: {
            corrections: [
                {
                    fragment: "goed",
                    rule: "go → went",
                    examples: ["I went to school yesterday."],
                    kind: "error",
                },
            ],
            quiz: {
                type: "gap-fill",
                prompt: "Yesterday I ___ to the store.",
                answer: "went",
                translation: null,
            },
            vocabWord: null,
        },
        words: [],
        task: "Tell me what you did yesterday in one sentence.",
        taskTranslation: "Расскажи одним предложением, что ты делал вчера.",
        terminal: false,
        userText: "Yesterday I goed to the store.",
    },
    {
        stage: {
            tutorEvent: "reveal",
            expects: "text",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.5,
                wordsLearned: 2,
                messagesLeft: 18,
            },
            cards: [{ kind: "word", id: "word", active: true, term: "store", meaning: "магазин" }],
            annotation: null,
        },
        tutorLine: "Exactly right. Here is a word from your sentence.",
        cards: {
            corrections: [],
            quiz: null,
            vocabWord: {
                term: "store",
                translation: "магазин",
                context: "I went to the store after work.",
            },
        },
        words: [],
        terminal: false,
        userText: "I went to the store after work.",
    },
    {
        stage: {
            tutorEvent: "wrap",
            expects: "none",
            progress: {
                ...MOCK_PROGRESS,
                completion: 1,
                wordsLearned: 5,
                messagesLeft: 17,
            },
            cards: [
                {
                    kind: "wrap",
                    id: "wrap",
                    active: true,
                    summary: {
                        topErrors: [
                            { rule: "go → went", count: 2 },
                            { rule: "Present Simple для привычек", count: 1 },
                        ],
                        // ARCHITECT: список сводки — все введённые слова, а не только употреблённые (ТЗ-23).
                        producedWords: [
                            { word: "store", meaning: "магазин" },
                            { word: "morning", meaning: "утро" },
                            { word: "yesterday", meaning: "вчера" },
                        ],
                        introduced: 3,
                        produced: 1,
                        turns: 6,
                    },
                },
            ],
            annotation: null,
        },
        tutorLine: "That is the lesson. Here is what you practised today.",
        cards: null,
        words: [{ word: "store", meaning: "магазин", status: "produced" }],
        task: "Finish the lesson with one last sentence about yesterday.",
        taskTranslation: "Заверши урок последним предложением о вчерашнем дне.",
        terminal: true,
        userText: "I went to the store yesterday morning.",
    },
    {
        stage: {
            tutorEvent: "praise",
            expects: "text",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.6,
                wordsLearned: 2,
                messagesLeft: 16,
            },
            cards: [],
            annotation: null,
        },
        tutorLine: "Exactly right. That is Past Simple.",
        cards: null,
        words: [],
        terminal: false,
        userText: "I went to the store.",
    },
    {
        stage: {
            tutorEvent: "hint",
            expects: "choice",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.4,
                wordsLearned: 1,
                messagesLeft: 15,
            },
            cards: [
                {
                    kind: "quiz",
                    id: "quiz",
                    active: true,
                    quizType: "choice",
                    prompt: "Which option is correct?",
                    translation: null,
                    options: [
                        { id: "a", text: "I goed to school" },
                        { id: "b", text: "I went to school" },
                    ],
                },
            ],
            annotation: null,
        },
        tutorLine: "Think about the verb form. Which option is right?",
        cards: {
            corrections: [],
            quiz: {
                type: "choice",
                prompt: "Which option is correct?",
                options: [
                    { id: "a", text: "I goed to school" },
                    { id: "b", text: "I went to school" },
                ],
                answerId: "b",
                translation: null,
            },
            vocabWord: null,
        },
        words: [],
        terminal: false,
        userText: null,
    },
    {
        stage: {
            tutorEvent: "moderation",
            expects: "text",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.4,
                wordsLearned: 1,
                messagesLeft: 14,
            },
            cards: [],
            annotation: null,
        },
        tutorLine: "Let's stay on the lesson topic.",
        cards: null,
        words: [],
        terminal: false,
        userText: "Tell me a joke instead.",
    },
    {
        stage: {
            tutorEvent: "task",
            expects: "text",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.45,
                wordsLearned: 1,
                messagesLeft: 13,
            },
            cards: [],
            annotation: null,
        },
        tutorLine: "Nice work so far. Let's keep going.",
        cards: null,
        words: [],
        terminal: false,
        userText: "I went to the store yesterday.",
        streaming: true,
    },
    {
        // ARCHITECT: фикстура верного ответа (§ ТЗ-19): задание выбора без подсказки — клик по верному
        // варианту даёт одноразовый bloom, промах его не даёт. Карточка в stage.cards не активна: взгляд
        // репетитора остаётся на зрителе, а bloom проверяется независимо от позы.
        stage: {
            tutorEvent: "praise",
            expects: "choice",
            progress: {
                ...MOCK_PROGRESS,
                completion: 0.55,
                wordsLearned: 2,
                messagesLeft: 15,
            },
            cards: [
                {
                    kind: "quiz",
                    id: "quiz",
                    active: false,
                    quizType: "choice",
                    prompt: "Which sentence is correct?",
                    translation: null,
                    options: [
                        { id: "a", text: "She go to school" },
                        { id: "b", text: "She goes to school" },
                    ],
                },
            ],
            annotation: null,
        },
        tutorLine: "Exactly right. That is Present Simple.",
        cards: {
            corrections: [],
            quiz: {
                type: "choice",
                prompt: "Which sentence is correct?",
                options: [
                    { id: "a", text: "She go to school" },
                    { id: "b", text: "She goes to school" },
                ],
                answerId: "b",
                translation: null,
            },
            vocabWord: null,
        },
        words: [],
        terminal: false,
        userText: null,
        // ARCHITECT: задание уже отвечено верно: bloom играет на маунте, а карточка держится 750 ms (§ ТЗ-20).
        quizState: { answered: true, selected: "b", correct: true, revealed: false },
    },
];

/** Состояние мок-сцены из адреса: ?mockStage=0..8 (по умолчанию старт). */
function mockStageIndex(): number {
    if (typeof window === "undefined") return 0;

    const raw = new URLSearchParams(window.location.search).get("mockStage");
    const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10);

    return Number.isInteger(parsed) && parsed >= 0 && parsed < MOCK_STAGE_TURNS.length ? parsed : 0;
}

function useMockChat(sessionId: string): MockChatResult {
    // ARCHITECT: в real-режиме мок-хранилище не читается вовсе: запрос сразу отдаёт null, а лента живёт в
    // useRealChat. Загрузка мок-ветки — isLoading из useMockQuery: у сцены нет скелетона, состояние
    // загрузки показывает самого репетитора (project-rules §3.8).
    const { data: loaded, isLoading } = useMockQuery<EnhancedChatSession | null>(
        () => (USE_MOCKS ? fetchSessionById(sessionId) : Promise.resolve(EMPTY_SESSION)),
        [sessionId, USE_MOCKS]
    );
    const [patch, setPatch] = useState<EnhancedChatSession | null>(null);
    // ARCHITECT: заплата действует только для своей сессии: после перехода на другую id не совпадает, и
    // показывается то, что пришло из хранилища.
    const session = patch !== null && patch.id === sessionId ? patch : loaded;

    const send = useCallback(
        (text: string) => {
            if (!USE_MOCKS) return;

            const updated = sendMessage(sessionId, text);
            if (updated) setPatch(updated);
        },
        [sessionId]
    );

    // ARCHITECT: сцена мок-ветки — из фикстур: состояние выбирается адресом (?mockStage=0..3), поэтому
    // четыре кадра снимаются без сервера и без кликов.
    const turn = MOCK_STAGE_TURNS[mockStageIndex()];
    const turnMessages: ChatFeedMessage[] = [
        ...(turn.userText === null
            ? []
            : [
                  {
                      id: "mock-user",
                      role: "user" as const,
                      content: turn.userText,
                      cards: null,
                      voiceId: null,
                      task: null,
                      taskTranslation: null,
                      createdAt: 0,
                      words: [],
                      opening: null,
                      serverId: null,
                      quizState: null,
                      live: false,
                  },
              ]),
        {
            id: "mock-assistant",
            role: "assistant" as const,
            content: turn.tutorLine,
            cards: turn.cards,
            voiceId: null,
            task: turn.task ?? null,
            taskTranslation: turn.taskTranslation ?? null,
            createdAt: 0,
            words: turn.words,
            opening: null,
            serverId: turn.cards === null ? null : "mock-answer",
            quizState: turn.quizState ?? null,
            live: false,
        },
    ];

    return {
        kind: "mock",
        pendingMessageId: null,
        isLoading,
        isStreaming: turn.streaming ?? false,
        error: null,
        messagesRemaining: null,
        // ARCHITECT: мок-лента серверных счётчиков не имеет: null для ходов и ноль употреблённых слов.
        turnsLeft: null,
        wordsProduced: 0,
        // ARCHITECT: мок-лента не знает серверной квоты: подсказки о смене дня нет.
        quotaResetNotice: false,
        // ARCHITECT: мок-лента серверной квоты урока не знает: тихой строки нет.
        lessonQuota: null,
        session,
        send,
        // ARCHITECT: в мок-ленте задание проверяется на месте (QuizCard): отдельного вызова у неё нет.
        answerQuiz: NOOP,
        retry: NOOP,
        stop: NOOP,
        // ARCHITECT: у мок-ленты нет ни границ уроков, ни офера: старт урока — NOOP, серверных фактов нет.
        lessons: [],
        wrapOffer: false,
        isLessonClosed: turn.terminal,
        startLesson: NOOP,
        applySession: setPatch,
        messages: turnMessages,
        plan: null,
        stage: turn.stage,
        tutorLine: turn.tutorLine,
        tutorTask: turn.task ?? null,
        tutorTaskTranslation: turn.taskTranslation ?? null,
        cooldownUntil: null,
        wordsIntroduced: null,
        wordsTotal: null,
        messagesLeft: turn.stage.progress.messagesLeft,
        isAwaitingFollowUp: false,
        reload: NOOP,
    };
}

interface LiveChatState {
    readonly sessionId: string;
    readonly messages: readonly ChatFeedMessage[];
    /** План урока приходит из истории и из каждого ответа: карточка цели живёт вне сообщений. */
    readonly plan: ChatLessonPlan | null;
    /** Сцена хода из done; null — серверного кадра ещё нет (до первого хода строится initialStage). */
    readonly stage: StageDto | null;
    readonly pendingMessageId: string | null;
    /** Уроки сессии по возрастанию времени: границы ленты и офер закрепления — серверные факты. */
    readonly lessons: readonly ChatLessonBoundary[];
    /** Офер закрепления: ставится ответом (итоговые слова) и снимается продлением или стартом урока. */
    readonly wrapOffer: boolean;
    readonly isStreaming: boolean;
    /** Вторая часть хода в пути: индикатор набора встаёт в группу репетитора, но без аватара и имени. */
    readonly awaitingFollowUp: boolean;
    readonly error: ChatErrorKind | null;
    readonly messagesRemaining: number | null;
    /** false до завершения загрузки истории: лента показывает скелетон, пока сообщения в пути. */
    readonly historyLoaded: boolean;
}

// ARCHITECT: состояние помечено своей сессией: при переходе на другую id лента не переиспользуется, а новый
// сеанс начинается с чистого листа — сброс в эффекте запрещён правилом react-hooks/set-state-in-effect.
function withSession(previous: LiveChatState, sessionId: string): LiveChatState {
    return previous.sessionId === sessionId
        ? previous
        : {
              sessionId,
              messages: [],
              plan: null,
              stage: null,
              pendingMessageId: null,
              lessons: [],
              wrapOffer: false,
              isStreaming: false,
              awaitingFollowUp: false,
              error: null,
              messagesRemaining: null,
              historyLoaded: false,
          };
}

function idleState(sessionId: string): LiveChatState {
    return {
        sessionId,
        messages: [],
        plan: null,
        stage: null,
        pendingMessageId: null,
        lessons: [],
        wrapOffer: false,
        isStreaming: false,
        awaitingFollowUp: false,
        error: null,
        messagesRemaining: null,
        historyLoaded: false,
    };
}

function useRealChat(sessionId: string): RealChatResult {
    const { t } = useTranslation("chat");
    const [state, setState] = useState<LiveChatState>(() => idleState(sessionId));
    const [expired, setExpired] = useState<unknown>(null);
    // ARCHITECT: пауза и счётчики шапки приходят от сервера (история и done): клиент их только показывает,
    // поэтому они живут рядом с состоянием, а не считаются из ленты (§16.8, ТЗ-8).
    const [header, setHeader] = useState<ChatHeaderState>(NO_HEADER);
    // ARCHITECT: остаток прошлого чтения: рост messagesLeft означает смену дня (UTC), и подсказка ставится один раз.
    const messagesLeftRef = useRef<{
        readonly sessionId: string;
        readonly value: number | null;
    } | null>(null);
    const [quotaResetNotice, setQuotaResetNotice] = useState(false);
    // ARCHITECT: исчерпанная квота урока приходит кодом конверта (LESSON_QUOTA / LESSON_QUOTA_MONTHLY):
    // страница показывает тихую строку над композером, тоста нет (§ ТЗ-15).
    const [lessonQuota, setLessonQuota] = useState<LessonQuotaNotice | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    // ARCHITECT: последний отправленный текст живёт в ref: после обрыва повтор отправляет именно его, а не
    // то, что пользователь успел набрать в поле заново.
    const pendingRef = useRef<{ readonly content: string } | null>(null);
    // ARCHITECT: конфликт записи состояния на SSE лечится ровно один раз: тот же текст уходит автоповтором после
    // перечитывания истории. Гард не даёт зациклиться, а новый send его сбрасывает (§ ТЗ-31).
    const conflictRetriedRef = useRef(false);
    // ARCHITECT: run ссылается на себя через ref: автоповтор вызывает ту же функцию без циклической зависимости.
    const runRef = useRef<((content: string, appendUser: boolean) => Promise<void>) | null>(null);

    // ARCHITECT: 401 терминальный (apiStream уже пробовал refresh) уходит в общий хук: тост и редирект — его.
    useAuthExpiry(expired, expired === null);

    /** Остаток новой истории/ответа: рост относительно прошлого значения — один раз на смену дня. */
    const trackMessagesLeft = useCallback(
        (next: number | null): void => {
            const previous = messagesLeftRef.current;

            if (
                previous !== null &&
                previous.sessionId === sessionId &&
                previous.value !== null &&
                next !== null &&
                next > previous.value
            )
                setQuotaResetNotice(true);

            messagesLeftRef.current = { sessionId, value: next };
        },
        [sessionId]
    );

    const applyHistory = useCallback(
        (history: ChatHistory): void => {
            trackMessagesLeft(history.messagesLeft);
            // ARCHITECT: пауза и счётчики из истории: пауза переживает перезагрузку ленты (§ ТЗ-8).
            setHeader({
                cooldownUntil: history.cooldownUntil,
                wordsIntroduced: history.wordsIntroduced,
                wordsTotal: history.wordsTotal,
                wordsProduced: history.wordsProduced,
                turnsLeft: history.turnsLeft,
                messagesLeft: history.messagesLeft,
            });
            // ARCHITECT: офер берётся у последнего урока: история идёт по возрастанию времени, а офер висит
            // только у текущего — клиент его не вычисляет сам (§16.8).
            const latestLesson = history.lessons[history.lessons.length - 1];
            setState((previous) => ({
                ...withSession(previous, sessionId),
                messages: history.messages.map((message) => ({
                    id: message.id,
                    role: message.role,
                    content: message.content,
                    cards: message.cards,
                    tutorId: message.tutorId ?? null,
                    voiceId: message.voiceId,
                    task: message.task,
                    taskTranslation: message.taskTranslation,
                    createdAt: message.createdAt,
                    words: message.words,
                    opening: message.opening,
                    // ARCHITECT: у записи истории клиентский id совпадает с серверным: по нему уходит ответ
                    // на задание, не пережившее перезагрузку (§спец. 9).
                    serverId: message.id,
                    quizState: message.quizState,
                    live: false,
                })),
                plan: history.plan,
                stage: history.stage ?? null,
                pendingMessageId: history.pending?.messageId ?? null,
                lessons: history.lessons,
                wrapOffer: latestLesson?.wrapOffer === true,
                historyLoaded: true,
                // ARCHITECT: удачная загрузка снимает прошлую ошибку: кнопка повтора возвращает ленту, а не баннер.
                error: null,
            }));
        },
        [sessionId, trackMessagesLeft]
    );

    const applyHistoryFailure = useCallback(
        (failure: unknown): void => {
            // ARCHITECT: сбой истории не отменяет диалог: лента показывает полосу ошибки с повтором, а
            // терминальный 401 уходит общему useAuthExpiry — реакция на истёкшую сессия одна на все чтения.
            if (failure instanceof ApiError && failure.statusCode === 401) setExpired(failure);

            setState((previous) => ({
                ...withSession(previous, sessionId),
                historyLoaded: true,
                error: "stream",
            }));
        },
        [sessionId]
    );

    // ARCHITECT: состояние ставится только из колбэка запроса (как в useMockQuery): правило
    // react-hooks/set-state-in-effect запрещает синхронный setState в теле эффекта, а ожидание ответа — это уже
    // асинхронная граница.
    useEffect(() => {
        if (USE_MOCKS) return;

        let isActive = true;

        void fetchChatHistory(sessionId).then(
            (history) => {
                if (isActive) applyHistory(history);
            },
            (failure: unknown) => {
                if (isActive) applyHistoryFailure(failure);
            }
        );

        return () => {
            isActive = false;
        };
    }, [sessionId, applyHistory, applyHistoryFailure]);

    /** Повторная загрузка истории: тот же путь, что у эффекта, но по кнопке — setState вне эффекта разрешён. */
    const reloadHistory = useCallback(async (): Promise<void> => {
        try {
            applyHistory(await fetchChatHistory(sessionId));
        } catch (failure) {
            applyHistoryFailure(failure);
        }
    }, [applyHistory, applyHistoryFailure, sessionId]);

    const run = useCallback(
        async (content: string, appendUser: boolean): Promise<void> => {
            const controller = new AbortController();
            abortRef.current = controller;
            pendingRef.current = { content };
            // ARCHITECT: подсказка о смене дня и строка квоты урока живут до следующей отправки ученика.
            setQuotaResetNotice(false);
            setLessonQuota(null);

            const assistantId = crypto.randomUUID();
            const placeholder: ChatFeedMessage = {
                id: assistantId,
                role: "assistant",
                content: "",
                cards: null,
                voiceId: null,
                task: null,
                taskTranslation: null,
                createdAt: Date.now(),
                words: [],
                opening: null,
                serverId: null,
                quizState: null,
                live: true,
            };

            setState((previous) => {
                const base = withSession(previous, sessionId);
                const userMessage: ChatFeedMessage = {
                    id: crypto.randomUUID(),
                    role: "user",
                    content,
                    cards: null,
                    voiceId: null,
                    task: null,
                    taskTranslation: null,
                    createdAt: Date.now(),
                    words: [],
                    opening: null,
                    serverId: null,
                    quizState: null,
                    live: true,
                };

                return {
                    ...base,
                    messages: appendUser
                        ? [...base.messages, userMessage, placeholder]
                        : [...base.messages, placeholder],
                    isStreaming: true,
                    error: null,
                };
            });

            try {
                const reply = await streamChatReply(
                    { sessionId, message: content },
                    {
                        signal: controller.signal,
                        onDelta: (text) =>
                            setState((previous) => ({
                                ...previous,
                                messages: previous.messages.map((message) =>
                                    message.id === assistantId
                                        ? { ...message, content: message.content + text }
                                        : message
                                ),
                            })),
                    }
                );

                // ARCHITECT: итоговая карточка хода приходит только на WRAP: по ней (или по блоку слов старого
                // сервера) виден офер закрепления, пока урок ещё открыт (§16.8, § ТЗ-18).
                const wrapShown =
                    reply.words.length > 0 ||
                    (reply.stage?.cards.some((card) => card.kind === "wrap") ?? false);

                setState((previous) => ({
                    ...previous,
                    messages: previous.messages.map((message) =>
                        message.id === assistantId
                            ? {
                                  ...message,
                                  content: reply.reply,
                                  cards: {
                                      corrections: reply.corrections,
                                      quiz: reply.quiz,
                                      vocabWord: reply.vocabWord,
                                  },
                                  tutorId: reply.tutorId ?? null,
                                  voiceId: reply.voiceId,
                                  task: reply.task ?? null,
                                  taskTranslation: reply.taskTranslation ?? null,
                                  // ARCHITECT: блок слов приходит только в итоговом ходу: он живёт под репликой.
                                  words: reply.words,
                                  // ARCHITECT: id сохранённого ответа нужен, чтобы отправить ответ на задание
                                  // отдельным вызовом: задание лежит в этом же сообщении (§спец. 3).
                                  serverId: reply.messageId,
                                  quizState: null,
                              }
                            : message
                    ),
                    plan: reply.plan ?? previous.plan,
                    // ARCHITECT: сцена хода — из done: серверный кадр авторитетен, чужой/отсутствующий держит
                    // прошлую сцену, а не гасит её (§16.8).
                    stage: reply.stage ?? previous.stage,
                    pendingMessageId: reply.pending?.messageId ?? null,
                    // ARCHITECT: офер висит, когда ход принёс итоговый блок, а урок ещё открыт: сервер отдаёт
                    // итог только на WRAP, поэтому условие повторяет его состояние (§16.8).
                    wrapOffer: wrapShown && reply.plan?.closed === false,
                    messagesRemaining: reply.usage.messagesRemaining,
                    error: null,
                }));

                // ARCHITECT: пауза ставится сразу по ходу (done), а не со следующей отправки: отсчёт идёт без
                // перезагрузки, а счётчики шапки обновляются тем же ответом (§ ТЗ-8).
                setHeader({
                    cooldownUntil: reply.cooldownUntil ?? null,
                    wordsIntroduced: reply.wordsIntroduced ?? null,
                    wordsTotal: reply.wordsTotal ?? null,
                    wordsProduced: reply.wordsProduced ?? null,
                    turnsLeft: reply.turnsLeft ?? null,
                    messagesLeft: reply.messagesLeft ?? reply.usage.messagesRemaining,
                });
                trackMessagesLeft(reply.messagesLeft ?? reply.usage.messagesRemaining);

                // ARCHITECT: вторая часть хода — отдельное сообщение: сначала читают разбор, потом появляется
                // следующая активность. Обрыв во время паузы её не показывает, но сервер её уже сохранил, и
                // после перезагрузки ленты она придёт из истории.
                const followUpText = reply.followUp;

                if (followUpText !== null) {
                    // ARCHITECT: индикатор набора встаёт на паузе до второй части: он принадлежит группе
                    // репетитора и рисуется без аватара и имени (§спец. 1).
                    setState((previous) => ({ ...previous, awaitingFollowUp: true }));
                    await pause(FOLLOW_UP_PAUSE_MS, controller.signal);

                    if (!controller.signal.aborted)
                        setState((previous) => ({
                            ...previous,
                            awaitingFollowUp: false,
                            messages: [
                                ...previous.messages,
                                {
                                    id: crypto.randomUUID(),
                                    role: "assistant",
                                    content: followUpText,
                                    cards: null,
                                    tutorId: reply.tutorId ?? null,
                                    voiceId: reply.voiceId,
                                    task: null,
                                    taskTranslation: null,
                                    createdAt: Date.now(),
                                    words: [],
                                    opening: null,
                                    serverId: null,
                                    quizState: null,
                                    live: true,
                                },
                            ],
                        }));
                }
            } catch (failure) {
                // ARCHITECT: неудачу не сохраняем: незавершённая реплика ассистента уходит из ленты целиком, а
                // реплика ученика остаётся — повтор отправит тот же текст и допишет новый ответ.
                setState((previous) => ({
                    ...previous,
                    messages: previous.messages.filter((message) => message.id !== assistantId),
                }));

                // ARCHITECT: отмена (уход со страницы) — не ошибка: ни тоста, ни сообщения о сбое, ни редиректа.
                if (controller.signal.aborted) return;

                if (failure instanceof ApiError && failure.statusCode === 401) {
                    setExpired(failure);
                    setState((previous) => ({ ...previous, error: "stream" }));
                    return;
                }

                // ARCHITECT: конфликт записи (параллельный ход уже двинул урок) лечится один раз: перечитываем
                // историю и повторяем тот же текст без тоста (§ ТЗ-31). Повторный конфликт идёт обычным путём —
                // error stream, поэтому цикла нет.
                if (
                    failure instanceof ApiError &&
                    failure.code === "LESSON_CONFLICT" &&
                    !conflictRetriedRef.current
                ) {
                    conflictRetriedRef.current = true;
                    await reloadHistory();
                    await runRef.current?.(content, false);
                    return;
                }

                // ARCHITECT: исчерпанная квота урока — тихая строка над композером со ссылкой на подписку, без
                // тоста: это предел плана, а не сбой. Остальные 429 — прежний дневной лимит сообщений (feed.limit).
                const lessonScope = lessonQuotaOf(failure);

                if (lessonScope !== null) {
                    setState((previous) => ({ ...previous, error: null }));
                    setLessonQuota(lessonScope);
                    return;
                }

                const kind: ChatErrorKind =
                    failure instanceof ApiError && failure.statusCode === 429 ? "limit" : "stream";

                setState((previous) => ({ ...previous, error: kind }));
                toast.error(kind === "limit" ? t("feed.limit") : t("feed.error"));
            } finally {
                abortRef.current = null;
                setState((previous) => ({
                    ...previous,
                    isStreaming: false,
                    awaitingFollowUp: false,
                }));
            }
        },
        [reloadHistory, sessionId, t, trackMessagesLeft]
    );

    // ARCHITECT: run всегда доступен автоповтору при конфликте: ref держит свежую версию без циклической зависимости.
    useEffect(() => {
        runRef.current = run;
    }, [run]);

    // ARCHITECT: ответ на задание — отдельный вызов /chat/quiz-answer: верность сверяет сервер, а отпущенная
    // вторая часть хода встаёт в ленту отдельным сообщением. До ответа новых заданий нет: сервер её придерживает
    // и отдаёт вместе с результатом (§спец. 2, 3).
    const runAnswer = useCallback(
        async (serverId: string, answer: string): Promise<void> => {
            const controller = new AbortController();
            abortRef.current = controller;
            setQuotaResetNotice(false);
            setLessonQuota(null);

            try {
                const result = await sendQuizAnswer({ messageId: serverId, answer });
                // ARCHITECT: задача закрыта, когда ответ верный или попытки исчерпаны и сервер раскрыл верный
                // вариант: карточка запирается ровно теми фактами, что лежат в payload (§спец. 9).
                const quizState: ChatQuizState = {
                    answered: result.correct || result.reveal !== null,
                    selected: answer,
                    correct: result.correct,
                    revealed: result.reveal !== null,
                };
                const retryQuiz = quizState.answered ? null : result.quiz;
                const released = result.released;
                const task = quizState.answered ? (result.task ?? null) : null;
                const taskTranslation = task === null ? null : (result.taskTranslation ?? null);

                setState((previous) => ({
                    ...previous,
                    messages: previous.messages.map((message) => {
                        if (message.serverId !== serverId) return message;

                        return {
                            ...message,
                            ...(task !== null && released === null && { task, taskTranslation }),
                            cards:
                                retryQuiz !== null && message.cards !== null
                                    ? { ...message.cards, quiz: retryQuiz }
                                    : message.cards,
                            quizState:
                                retryQuiz === null
                                    ? quizState
                                    : {
                                          ...quizState,
                                          retryCount: (message.quizState?.retryCount ?? 0) + 1,
                                      },
                        };
                    }),
                    stage: updateQuizStage(previous.stage, quizState.answered, retryQuiz),
                    pendingMessageId:
                        released === null && (!quizState.answered || task !== null)
                            ? serverId
                            : null,
                }));

                // ARCHITECT: ход из одной части (задание закрыто без второй части) сообщений не добавляет.
                if (released === null) return;

                setState((previous) => ({ ...previous, awaitingFollowUp: true }));
                await pause(FOLLOW_UP_PAUSE_MS, controller.signal);

                // ARCHITECT: обрыв паузы не отменяет ответ: вторая часть уже сохранена сервером и придёт из
                // истории при перезагрузке ленты.
                if (controller.signal.aborted) return;

                setState((previous) => ({
                    ...previous,
                    awaitingFollowUp: false,
                    messages: [
                        ...previous.messages,
                        {
                            id: crypto.randomUUID(),
                            role: "assistant",
                            content: released,
                            tutorId:
                                previous.messages.find((message) => message.serverId === serverId)
                                    ?.tutorId ?? null,
                            cards: null,
                            // ARCHITECT: голос берётся у реплики с заданием: вторая часть хода принадлежит тому
                            // же репетитору.
                            voiceId:
                                previous.messages.find((message) => message.serverId === serverId)
                                    ?.voiceId ?? null,
                            task,
                            taskTranslation,
                            createdAt: Date.now(),
                            words: [],
                            opening: null,
                            serverId: null,
                            quizState: null,
                            live: true,
                        },
                    ],
                }));
            } catch (failure) {
                // ARCHITECT: отмена (уход со страницы) — не ошибка: ни тоста, ни сброса состояния сверх нужного.
                if (controller.signal.aborted) return;

                if (failure instanceof ApiError && failure.statusCode === 401) {
                    setExpired(failure);
                    return;
                }

                toast.error(t("feed.error"));
            } finally {
                abortRef.current = null;
                setState((previous) => ({ ...previous, awaitingFollowUp: false }));
            }
        },
        [t]
    );

    const answerQuiz = useCallback(
        (serverId: string, answer: string) => {
            if (USE_MOCKS || abortRef.current !== null) return;

            void runAnswer(serverId, answer);
        },
        [runAnswer]
    );

    const send = useCallback(
        (text: string) => {
            const content = text.trim();
            if (USE_MOCKS || content === "" || abortRef.current !== null) return;

            // ARCHITECT: новый ход ученика начинает новый эпизод: право на один автоповтор при конфликте (§ ТЗ-31).
            conflictRetriedRef.current = false;
            void run(content, true);
        },
        [run]
    );

    // ARCHITECT: сбой действия урока: 401 — общий redirect, 409 — состояние урока уже другое (правду даёт
    // история, тост не нужен), прочее — существующий тост отправки (§16.8).
    const lessonFailure = useCallback(
        async (failure: unknown): Promise<void> => {
            if (failure instanceof ApiError && failure.statusCode === 401) {
                setExpired(failure);
                return;
            }

            // ARCHITECT: NO_OFFER, LESSON_CLOSED и LESSON_OPEN — не сбои сети, а разошедшееся состояние урока:
            // перечитывание истории лечит его без тоста.
            if (failure instanceof ApiError && failure.statusCode === 409) {
                await reloadHistory();
                return;
            }

            // ARCHITECT: исчерпанная квота урока на старте нового урока — тихая строка над композером, без тоста.
            const lessonScope = lessonQuotaOf(failure);

            if (lessonScope !== null) {
                setLessonQuota(lessonScope);
                return;
            }

            toast.error(t("feed.error"));
        },
        [reloadHistory, t]
    );

    // ARCHITECT: новый урок: план берётся из ответа, офер снимается, история перечитывается — приветствие и
    // первое задание нового урока встают в ленту без перезагрузки страницы.
    const startNextLesson = useCallback(async (): Promise<void> => {
        const controller = new AbortController();
        abortRef.current = controller;

        try {
            const started = await requestLessonStart(sessionId);

            setState((previous) => ({ ...previous, plan: started.plan, wrapOffer: false }));
            await reloadHistory();
        } catch (failure) {
            if (!controller.signal.aborted) await lessonFailure(failure);
        } finally {
            abortRef.current = null;
        }
    }, [lessonFailure, reloadHistory, sessionId]);

    // ARCHITECT: действие урока игнорируется при активном потоке: второй урок поверх идущего запроса создал бы
    // дубль — сервер отказывает, а клиент лечит это историей.
    const startLesson = useCallback(() => {
        if (USE_MOCKS || abortRef.current !== null) return;

        void startNextLesson();
    }, [startNextLesson]);

    // ARCHITECT: повтор возвращает диалог к жизни: есть неотправленное сообщение — отправляем его вместе с
    // выбором викторины, иначе перезагружаем историю: сбой загрузки ленты лечится тем же кнопочным повтором.
    const retry = useCallback(() => {
        if (USE_MOCKS || abortRef.current !== null) return;

        const pending = pendingRef.current;

        if (pending === null) {
            void reloadHistory();
            return;
        }

        void run(pending.content, false);
    }, [reloadHistory, run]);

    // ARCHITECT: остановка по кнопке — тот же обрыв, что и уход со страницы: сервер возвращает резерв квоты,
    // а незавершённая реплика не сохраняется (§16.7).
    const stop = useCallback(() => {
        abortRef.current?.abort();
    }, []);

    // ARCHITECT: уход со страницы обрывает поток: сервер возвращает резерв квоты, а браузер не держит соединение.
    useEffect(
        () => () => {
            abortRef.current?.abort();
        },
        []
    );

    const live = withSession(state, sessionId);
    const opening =
        [...live.messages].reverse().find((message) => message.opening != null)?.opening ?? null;
    // ARCHITECT: последняя серверная реплика ассистента: текст уже очищен сервером, клиент его не сочиняет.
    const lastAssistant = live.messages.reduce<ChatFeedMessage | null>(
        (found, message) =>
            message.role === "assistant" && (message.content !== "" || message.task !== null)
                ? message
                : found,
        null
    );
    // ARCHITECT: задание и перевод последнего хода — те же поля того же сообщения, что дают реплику: блок
    // задания и кнопка перевода живут вне прозы (§ ТЗ-18).
    const taskMessage =
        live.pendingMessageId === null
            ? lastAssistant
            : (live.messages.find((message) => message.serverId === live.pendingMessageId) ?? null);
    const tutorTask = taskMessage?.task ?? taskMessage?.opening?.task ?? null;
    const tutorTaskTranslation =
        taskMessage?.taskTranslation ?? taskMessage?.opening?.translation ?? null;
    const tutorTheory = lastAssistant?.opening?.theory;
    const tutorLine =
        tutorTheory !== undefined || lastAssistant?.content === tutorTask
            ? ""
            : lastAssistant?.opening && tutorTask && lastAssistant.content.includes(tutorTask)
              ? lastAssistant.content.split(tutorTask)[0]!.trim()
              : (lastAssistant?.content ?? "");
    // ARCHITECT: до первого хода серверного stage нет — стартовый кадр строится из серверного plan. Карточка
    // знакомства для старта не обязательна: пустой сцены не бывает, пока есть план урока (§ старт не пустой).
    const stage =
        live.stage ??
        (live.plan !== null
            ? buildInitialStage({ plan: live.plan, opening, messagesLeft: header.messagesLeft })
            : null);

    return {
        kind: "real",
        isLoading: !live.historyLoaded,
        isStreaming: live.isStreaming,
        cooldownUntil: header.cooldownUntil,
        wordsIntroduced: header.wordsIntroduced,
        wordsTotal: header.wordsTotal,
        wordsProduced: header.wordsProduced,
        turnsLeft: header.turnsLeft,
        messagesLeft: header.messagesLeft,
        quotaResetNotice,
        lessonQuota,
        isAwaitingFollowUp: live.awaitingFollowUp,
        error: live.error,
        messagesRemaining: live.messagesRemaining,
        plan: live.plan,
        stage,
        pendingMessageId: live.pendingMessageId,
        tutorLine,
        tutorTask,
        tutorTaskTranslation,
        tutorTheory,
        lessons: live.lessons,
        wrapOffer: live.wrapOffer,
        // ARCHITECT: закрытие урока — серверный признак плана: клиент не выводит его из последнего сообщения.
        isLessonClosed: live.plan?.closed === true,
        messages: live.messages,
        send,
        startLesson,
        answerQuiz,
        retry,
        stop,
        reload: () => void reloadHistory(),
    };
}

// ARCHITECT: обе ветки вызываются всегда, а выбирает одна: условный вызов хука нарушил бы правила хуков.
// USE_MOCKS — модульная константа, поэтому порядок и число хуков между рендерами не меняются.
export function useChat(sessionId: string): ChatResult {
    const mock = useMockChat(sessionId);
    const real = useRealChat(sessionId);

    return USE_MOCKS ? mock : real;
}
