// ARCHITECT: модуль-хранилище прогресса и словаря поверх моков, по образцу api/sessions: экраны
// читают данные здесь, а не из моков напрямую. Асинхронные обёртки дают скелетонам настоящее
// состояние загрузки, синхронные моки остаются источником данных.

import { apiFetch } from "@/api/client";
import type { ChatQuiz } from "@/api/chat";
import { MOCK_VOCABULARY } from "@/api/mocks/progress";
import { delayMock } from "@/api/mockDelay";
import type { SessionSummaryDto } from "@/api/sessions";
import { USE_MOCKS } from "@/lib/env";
import type { EnglishLevel } from "@/types/onboarding";
import type { VocabularyWord } from "@/types/progress";

/** Активность одного дня недели: сообщения ученика за календарный день. */
export interface ProgressDayDto {
    readonly date: string;
    readonly messages: number;
}

export interface ProgressSession extends SessionSummaryDto {
    readonly topic?: string;
    readonly status?: "active" | "completed" | "abandoned";
}

export interface StudySummary {
    readonly completed: number;
    readonly activeDays: number;
    readonly messages: number;
    readonly days: readonly ProgressDayDto[];
    readonly resume: ProgressSession | null;
    readonly review: { id: string; term: string } | null;
}

// ARCHITECT: сводка прогресса — ровно те метрики, которые измеряет сервер (GET /api/progress). Минут практики,
// достижений и прогресса по режимам в схеме нет, поэтому их нет и в контракте: экран не выдумывает числа.
export interface ProgressDto {
    readonly level: EnglishLevel | null;
    readonly score: number | null;
    readonly sessionsTotal: number;
    readonly messagesTotal: number;
    readonly wordsTotal: number;
    readonly wordsDueToday: number;
    readonly streakDays: number;
    readonly weeklyActivity: readonly ProgressDayDto[];
    readonly recentSessions: readonly ProgressSession[];
    readonly study?: StudySummary;
}

/** Сообщения по дням недели от старого к новому: 0 — день без активности, а не пропуск дня. */
const MOCK_WEEK = [9, 0, 14, 6, 11, 3, 8] as const;
const mockMessages = MOCK_WEEK.reduce<number>((sum, count) => sum + count, 0);
const mockDays = Array.from({ length: 30 }, (_, index) => {
    const local = new Date();
    local.setDate(local.getDate() - 29 + index);
    return {
        date: local.toLocaleDateString("sv-SE"),
        messages: MOCK_WEEK[index - 23] ?? 0,
    };
});
const mockResume: ProgressSession = {
    id: "session_interview_1",
    title: null,
    tutorId: "max",
    mode: "interview",
    createdAt: new Date(Date.now() - 172800000).toISOString(),
    updatedAt: new Date(Date.now() - 3600000).toISOString(),
    status: "active",
};

// ARCHITECT: мок прогресса повторяет форму серверного DTO, поэтому экран не знает, откуда пришли данные.
// Идентификаторы сессий совпадают с мок-хранилищем: «продолжить обучение» в мок-режиме ведёт в живой диалог.
export const MOCK_PROGRESS: ProgressDto = {
    level: "B1",
    score: 58,
    sessionsTotal: 2,
    messagesTotal: mockMessages,
    study: {
        completed: 8,
        activeDays: MOCK_WEEK.filter(Boolean).length,
        messages: mockMessages,
        days: mockDays,
        resume: mockResume,
        review: null,
    },
    wordsTotal: 23,
    wordsDueToday: 6,
    streakDays: 4,
    weeklyActivity: mockDays.slice(-7),
    recentSessions: [
        mockResume,
        {
            id: "session_speaking_1",
            status: "active",
            title: null,
            tutorId: "luna",
            mode: "speaking",
            createdAt: new Date(Date.now() - 86400000).toISOString(),
            updatedAt: new Date(Date.now() - 7200000).toISOString(),
        },
    ],
};

// ARCHITECT: граница доверия к ответу API. 200-ответ может нести частичный payload (старый API не знает части
// полей), поэтому форма приводится к полной один раз здесь: Array.isArray и typeof вместо доверия типу DTO.
// Это не прячет сбои: 5xx остаётся ошибкой запроса (useProgress), а нормализуется только состав полученного JSON.
const DTO_LEVELS: readonly EnglishLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

function asRecord(value: unknown): Readonly<Record<string, unknown>> | null {
    return typeof value === "object" && value !== null
        ? (value as Readonly<Record<string, unknown>>)
        : null;
}

function asCount(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asLevel(value: unknown): EnglishLevel | null {
    return typeof value === "string" && (DTO_LEVELS as readonly string[]).includes(value)
        ? (value as EnglishLevel)
        : null;
}

/** Неделя: строка без даты не рисуется, поэтому мусорные элементы отбрасываются, а не превращаются в NaN. */
function asWeek(value: unknown): ProgressDayDto[] {
    if (!Array.isArray(value)) return [];

    const days: ProgressDayDto[] = [];

    for (const item of value) {
        const row = asRecord(item);

        if (row === null || typeof row.date !== "string") continue;

        days.push({ date: row.date, messages: asCount(row.messages) });
    }

    return days;
}

/** Сводки сессий: title необязателен — заголовок соберёт getSessionTitle; запись без id бесполезна. */
function asSessions(value: unknown): ProgressSession[] {
    if (!Array.isArray(value)) return [];

    const sessions: ProgressSession[] = [];

    for (const item of value) {
        const row = asRecord(item);

        if (row === null || typeof row.id !== "string" || typeof row.tutorId !== "string") continue;

        sessions.push({
            id: row.id,
            topic: typeof row.topic === "string" ? row.topic : undefined,
            status:
                row.status === "completed" || row.status === "active" || row.status === "abandoned"
                    ? row.status
                    : undefined,
            title: typeof row.title === "string" ? row.title : null,
            tutorId: row.tutorId,
            mode: typeof row.mode === "string" ? row.mode : "",
            createdAt: typeof row.createdAt === "string" ? row.createdAt : "",
            updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : "",
        });
    }

    return sessions;
}

function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Old responses count quota reservations. Never present those as accepted answers,
// infer completion from session count, or fill a missing day with a made-up zero.
function asStudy(value: unknown): StudySummary | undefined {
    const row = asRecord(value);
    if (
        !row ||
        !isCount(row.completed) ||
        !isCount(row.activeDays) ||
        !isCount(row.messages) ||
        !Array.isArray(row.days) ||
        row.days.length !== 30
    )
        return undefined;
    const days: ProgressDayDto[] = [];
    let previous: number | undefined;
    for (const input of row.days) {
        const day = asRecord(input);
        if (
            !day ||
            typeof day.date !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
            !isCount(day.messages)
        )
            return undefined;
        const date = Date.parse(day.date);
        if (
            !Number.isFinite(date) ||
            new Date(date).toISOString().slice(0, 10) !== day.date ||
            (previous !== undefined && date - previous !== 86_400_000)
        )
            return undefined;
        days.push({ date: day.date, messages: day.messages });
        previous = date;
    }
    const [session] = asSessions([row.resume]);
    const review = asRecord(row.review);
    return {
        completed: row.completed,
        messages: row.messages,
        activeDays: row.activeDays,
        days,
        resume: session?.status === "active" ? session : null,
        review:
            review &&
            typeof review.id === "string" &&
            typeof review.term === "string" &&
            review.term.trim()
                ? { id: review.id, term: review.term }
                : null,
    };
}

/** Полная сводка прогресса из ответа API; null — ответ не объект: это нарушение контракта, а не пустой прогресс. */
export function normalizeProgressDto(raw: unknown): ProgressDto | null {
    const source = asRecord(raw);

    if (source === null) return null;

    return {
        level: asLevel(source.level),
        study: asStudy(source.study),
        score:
            typeof source.score === "number" && Number.isFinite(source.score) ? source.score : null,
        sessionsTotal: asCount(source.sessionsTotal),
        messagesTotal: asCount(source.messagesTotal),
        wordsTotal: asCount(source.wordsTotal),
        wordsDueToday: asCount(source.wordsDueToday),
        streakDays: asCount(source.streakDays),
        weeklyActivity: asWeek(source.weeklyActivity),
        recentSessions: asSessions(source.recentSessions),
    };
}

// ARCHITECT: реальный транспорт — apiFetch (cookie-сессия + 401→refresh), не apiClient: чтение аутентифицировано
// кукой. Конверт { progress } распаковывается здесь, наружу уходит DTO.
export async function fetchProgressDto(
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
): Promise<ProgressDto> {
    if (USE_MOCKS) {
        await delayMock();

        return MOCK_PROGRESS;
    }

    const { progress } = await apiFetch<{ readonly progress: unknown }>(
        `/progress?timeZone=${encodeURIComponent(timeZone)}`
    );
    const normalized = normalizeProgressDto(progress);

    // ARCHITECT: подставить пустую сводку вместо нечитаемого ответа значило бы спрятать поломку контракта:
    // запрос падает, а «Обзор» показывает состояние ошибки с повтором.
    if (normalized === null) throw new Error("progress: payload is not an object");

    return normalized;
}

export async function fetchVocabulary(): Promise<VocabularyWord[]> {
    await delayMock();

    return MOCK_VOCABULARY;
}

/** Слово своего словаря: контракт GET /api/vocabulary; user_id наружу не отдаётся. */
export interface VocabularyEntryDto {
    id: string;
    term: string;
    translation: string | null;
    /** Пример предложения (context) и его перевод: null, если перевода нет. */
    context: string | null;
    exampleTranslation: string | null;
    sourceLessonId: string | null;
    /** Шаг Лейтнера 1..5: двигается исходом повторения. */
    stage: number;
    /** Когда слово снова показывать: ISO-строка, считает сервер. */
    nextDueAt: string;
    createdAt: string;
    updatedAt: string;
}

/** Исход повторения карточки: «верно» двигает шаг вперёд, «неверно» возвращает на первый. */
export type ReviewOutcome = "remembered" | "forgotten";

// ARCHITECT: мок повторяет серверный переход по шагам Лейтнера (server/routes/vocabulary.ts), потому что
// клиент не импортирует серверный модуль; одинаковые интервалы закреплены тестами обеих сторон.
const REVIEW_INTERVAL_DAYS: readonly number[] = [1, 3, 7, 14, 30];
const REVIEW_MAX_STAGE = 5;
const PINNED_INTERVAL_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

function nextReviewStep(
    stage: number,
    outcome: ReviewOutcome
): { readonly stage: number; readonly intervalDays: number } {
    if (outcome === "forgotten") return { stage: 1, intervalDays: 1 };

    const nextStage = Math.min(stage + 1, REVIEW_MAX_STAGE);
    // ARCHITECT: закреплённое слово (шаг 5) остаётся на пятом шаге и уходит на 90 дней, как на сервере.
    const intervalDays =
        stage === REVIEW_MAX_STAGE ? PINNED_INTERVAL_DAYS : REVIEW_INTERVAL_DAYS[nextStage - 1];

    return { stage: nextStage, intervalDays };
}

// ARCHITECT: адаптерный мок в границах серверной схемы (term 1..120, translation <=240, context <=500,
// example_translation <=500), без PII; null остаётся null — озвучки и уровня освоения в БД нет, и через
// API они не приходят.
export const MOCK_VOCABULARY_ENTRIES: VocabularyEntryDto[] = [
    {
        id: "5c1f8d42-1a3e-4b7c-9f2a-6d0e3b8c4a11",
        term: "collaborate",
        translation: "сотрудничать",
        context: "We need to collaborate on this project.",
        exampleTranslation: "Нам нужно сотрудничать над этим проектом.",
        sourceLessonId: null,
        stage: 1,
        nextDueAt: "2026-11-16T18:02:00.000Z",
        createdAt: "2026-11-16T18:02:00.000Z",
        updatedAt: "2026-11-16T18:02:00.000Z",
    },
    {
        id: "7e2b4c91-5d68-4a3f-8b1c-2f9a0d7e6b22",
        term: "deadline",
        translation: null,
        context: null,
        exampleTranslation: null,
        sourceLessonId: null,
        stage: 1,
        nextDueAt: "2026-11-15T07:10:00.000Z",
        createdAt: "2026-11-14T09:27:00.000Z",
        updatedAt: "2026-11-15T07:10:00.000Z",
    },
    {
        id: "9f4c2a10-3b7e-4d51-a0c8-4e2b1d6f7a33",
        term: "reliable",
        translation: "надёжный",
        context: "She is a reliable teammate.",
        exampleTranslation: "Она надёжный товарищ по команде.",
        sourceLessonId: null,
        stage: 2,
        nextDueAt: "2026-11-17T09:05:00.000Z",
        createdAt: "2026-11-15T11:40:00.000Z",
        updatedAt: "2026-11-17T09:05:00.000Z",
    },
    {
        id: "b6d1f0a4-7c92-4e38-9a15-3f8c5b2d9e44",
        term: "improve",
        translation: "улучшать",
        context: "I want to improve my speaking.",
        exampleTranslation: "Я хочу улучшить свою речь.",
        sourceLessonId: null,
        stage: 3,
        nextDueAt: "2026-11-19T08:20:00.000Z",
        createdAt: "2026-11-16T07:15:00.000Z",
        updatedAt: "2026-11-19T08:20:00.000Z",
    },
];

// ARCHITECT: реальный транспорт — apiFetch (cookie-сессия + CSRF + 401→refresh), не apiClient: чтение
// аутентифицировано кукой. Конверт { vocabulary } распаковывается здесь, наружу уходит массив DTO.
export async function fetchVocabularyEntries(): Promise<VocabularyEntryDto[]> {
    if (USE_MOCKS) {
        await delayMock();
        return MOCK_VOCABULARY_ENTRIES;
    }

    const { vocabulary } = await apiFetch<{ vocabulary: VocabularyEntryDto[] }>("/vocabulary");

    return vocabulary;
}

/** Элемент очереди повторения: слово и задание к нему. Задание — та же викторина, что в чате, поэтому
 * карточка повторения рисуется существующими компонентами (gap-fill, choice, word-order). */
export interface ReviewQueueItemDto {
    readonly id: string;
    readonly stage: number;
    readonly task: ChatQuiz;
}

/**
 * Мок очереди повторения: клиент не импортирует серверный генератор (server/vocabularyReview.ts), поэтому форма
 * задания повторяется здесь — как мок-переход Лейтнера ниже. Задание то же: выбор перевода с дистракторами из
 * других слов ученика.
 */
function mockReviewQueue(entries: readonly VocabularyEntryDto[]): ReviewQueueItemDto[] {
    const queue: ReviewQueueItemDto[] = [];

    for (const entry of entries) {
        const correct = (entry.translation ?? "").trim();

        if (correct === "") continue;

        const distractors = entries
            .map((other) => (other.translation ?? "").trim())
            .filter((text) => text !== "" && text.toLowerCase() !== correct.toLowerCase())
            .slice(0, 2);

        if (distractors.length === 0) continue;

        const options = [correct, ...distractors].map((text, index) => ({
            id: String.fromCharCode(97 + index),
            text,
        }));

        queue.push({
            id: entry.id,
            stage: entry.stage,
            task: { type: "choice", prompt: entry.term, options, answerId: "a" },
        });
    }

    return queue;
}

// ARCHITECT: очередь повторения приходит готовой с сервера: задание собирает он (детерминированно и без модели),
// а клиент только проверяет ответ. Форма очереди — доверенный контракт нашего API, как и конверт списка.
export async function fetchReviewQueue(): Promise<ReviewQueueItemDto[]> {
    if (USE_MOCKS) {
        await delayMock();

        return mockReviewQueue(MOCK_VOCABULARY_ENTRIES);
    }

    const { queue } = await apiFetch<{ queue: ReviewQueueItemDto[] }>("/vocabulary/review");

    return queue;
}

// ARCHITECT: запись исхода повторения: шаг и дату следующего показа считает сервер, клиент только сообщает
// «помню»/«забыл». Мок двигает ту же запись в MOCK_VOCABULARY_ENTRIES, чтобы повторный рендер увидел новый шаг.
export async function markWordReviewed(
    id: string,
    outcome: ReviewOutcome
): Promise<VocabularyEntryDto> {
    if (USE_MOCKS) {
        await delayMock();
        const entry = MOCK_VOCABULARY_ENTRIES.find((item) => item.id === id);

        if (entry === undefined) throw new Error(`Слово не найдено: ${id}`);

        const step = nextReviewStep(entry.stage, outcome);

        entry.stage = step.stage;
        entry.nextDueAt = new Date(Date.now() + step.intervalDays * DAY_MS).toISOString();
        entry.updatedAt = new Date().toISOString();

        return entry;
    }

    const { entry } = await apiFetch<{ entry: VocabularyEntryDto }>(`/vocabulary/${id}`, {
        method: "PATCH",
        body: { reviewed: outcome },
    });

    return entry;
}
