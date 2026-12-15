// ARCHITECT: стабильный префикс системного промпта — контракт кэша провайдера: две директивы хода одного урока
// обязаны дать одинаковый текст до строки-маркера "LESSON_STATE:". Тест держит границу стабильного и
// волатильного блоков, чтобы порядок сборки промпта не разъехался с ожиданием кэша (§16.8).

import { describe, expect, it } from "vitest";

import { buildLessonPlan } from "./lessonPlan.ts";
import type { LessonPlan } from "./lessonPlan.ts";
import { buildLessonState, turnDirectives } from "./lessonState.ts";
import type { LessonDirectives, LessonState } from "./lessonState.ts";
import { buildSystemPrompt } from "./prompt.ts";
import type { PromptTurn } from "./prompt.ts";
import { TUTORS } from "../tutorCatalog.ts";

const PLAN: LessonPlan = buildLessonPlan({ level: "B1", mode: "speaking", locale: "ru" });
const MARKER = "LESSON_STATE:";

/** Состояние урока на нужном этапе: база — как у движка, остальное задаёт тест. */
function stateAt(turnsLeft: number, overrides: Partial<LessonState> = {}): LessonState {
    return {
        ...buildLessonState({ level: "B1", mode: "speaking", locale: "ru", plan: PLAN, turnsLeft }),
        ...overrides,
    };
}

const IDLE_TURN: PromptTurn = { phase: "awaiting_user", task: null, cyrillic: false, start: false };
const START_TURN: PromptTurn = { phase: "awaiting_user", task: null, cyrillic: true, start: true };

/** Промпт с заданными директивами и состоянием хода: остальные поля входа фиксированы. */
function prompt(lesson: LessonDirectives, turn: PromptTurn, plan: LessonPlan = PLAN): string {
    return buildSystemPrompt({
        tutor: TUTORS[0],
        mode: "speaking",
        level: "B1",
        explanationLocale: "ru",
        autoCorrection: true,
        history: [],
        message: "Hello",
        plan,
        activity: "quick-choice",
        perk: null,
        lesson,
        turn,
    });
}

/** Стабильный префикс: всё до строки-маркера "LESSON_STATE:". */
function stablePrefix(text: string): string {
    const at = text.indexOf(`\n${MARKER}`);

    if (at < 0) throw new Error("промпт не несёт маркер LESSON_STATE");

    return text.slice(0, at);
}

describe("buildSystemPrompt", () => {
    it("держит стабильный префикс одинаковым при смене хода", () => {
        const first = prompt(turnDirectives(stateAt(3), 3), IDLE_TURN);
        const second = prompt(turnDirectives(stateAt(10, { turn_index: 3 }), 12), START_TURN);

        expect(stablePrefix(first)).toBe(stablePrefix(second));
        expect(stablePrefix(first).length).toBeGreaterThan(0);
        // Волатильная часть при этом различается: директивы хода и ход действительно другие.
        expect(first).not.toBe(second);
    });

    it("меняет стабильный префикс при смене плана урока", () => {
        const base = stablePrefix(prompt(turnDirectives(stateAt(3), 3), IDLE_TURN));
        const changed = stablePrefix(
            prompt(
                turnDirectives(stateAt(3), 3),
                IDLE_TURN,
                buildLessonPlan({ level: "A1", mode: "general", locale: "ru" })
            )
        );

        expect(changed).not.toBe(base);
    });

    it("несёт маркер LESSON_STATE ровно один раз", () => {
        const text = prompt(turnDirectives(stateAt(3), 3), IDLE_TURN);
        const markerLines = text.split("\n").filter((line) => line.startsWith(MARKER));

        expect(markerLines).toHaveLength(1);
        expect(text.split(MARKER)).toHaveLength(2);
    });

    it("не включает историю сообщений в системный промпт", () => {
        const text = buildSystemPrompt({
            tutor: TUTORS[0],
            mode: "speaking",
            level: "B1",
            explanationLocale: "ru",
            autoCorrection: true,
            history: [{ role: "user", content: "SECRET_HISTORY_SENTINEL" }],
            message: "Hello",
            plan: PLAN,
            activity: "quick-choice",
            perk: null,
            lesson: turnDirectives(stateAt(3), 3),
            turn: IDLE_TURN,
        });

        expect(text).not.toContain("SECRET_HISTORY_SENTINEL");
    });
});

// ARCHITECT: промпт и движок не противоречат друг другу: при открытой задаче модель не получает директив нового
// задания и слова, служебный вопрос требует прямого ответа, followUp всегда null, а мёртвой ветки wrap в промпте
// нет — на итоговом ходу модель не вызывается (§ ТЗ-28).
describe("согласованность промпта и движка", () => {
    const OPEN_TASK: PromptTurn = {
        phase: "awaiting_user",
        task: {
            kind: "open",
            messageId: "00000000-0000-4000-8000-000000000000",
            prompt: "Describe your morning.",
            attempts: 0,
            quizType: null,
        },
        cyrillic: false,
        start: false,
    };

    it("при открытой задаче запрещает новое задание и слово и не требует викторину", () => {
        const text = prompt(turnDirectives(stateAt(3), 3), OPEN_TASK);

        expect(text).toContain("новое задание и новое слово урока не выдавай");
        expect(text).not.toContain("Ход обязан нести викторину типа");
        expect(text).not.toContain("Активной задачи нет");
    });

    it("не требует второе задание или слово при незакрытой задаче даже в S2", () => {
        const state = stateAt(12, { stage: "S2", turn_index: 1 });
        const lesson = {
            ...turnDirectives(state, 12),
            quizRequired: true,
            wordDue: true,
            nextWord: state.words[0]!,
        };
        const blocked = prompt(lesson, OPEN_TASK);
        expect(blocked).not.toContain("Ход обязан нести викторину типа");
        expect(blocked).not.toContain("обязательно употреби");
        expect(blocked).not.toContain("Пример ответа для задания");
        expect(blocked).not.toContain("Describe your morning.");
        const ready = prompt(lesson, IDLE_TURN);
        expect(ready).toContain("Ход обязан нести викторину типа");
        expect(ready).toContain("обязательно употреби");
        expect(ready).toContain("examples[0]");
        expect(ready).not.toContain(lesson.frame);
        expect(ready).not.toContain(lesson.example);
        expect(ready).not.toContain("явным вопросом в прозе");
    });

    it("служебный вопрос требует прямого ответа в прозе", () => {
        const text = prompt(
            turnDirectives(stateAt(3), 3, { redirect: false, changeTask: false, meta: true }),
            IDLE_TURN
        );

        expect(text).toContain("ответь на него прямо одной строкой в прозе");
    });

    it("followUp всегда null и не требуется от модели", () => {
        const text = prompt(turnDirectives(stateAt(3), 3), IDLE_TURN);

        expect(text).toContain("followUp всегда null");
        expect(text).not.toContain("полем followUp");
    });

    it("на итоговом ходу мёртвой ветки wrap в промпте нет", () => {
        const text = prompt(turnDirectives(stateAt(0), 0), IDLE_TURN);

        expect(text).not.toContain("Это последний ход урока");
        expect(text).not.toContain("вопросов не задавай");
    });
});
