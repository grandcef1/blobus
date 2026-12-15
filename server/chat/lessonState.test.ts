// ARCHITECT: движок урока — чистые функции, поэтому здесь проверяются его правила без сети и стека: границы
// pacing, расписание слов, переходы и потолок, метрики правила, лимиты длины по режимам, сборка карточек и
// викторин сервером, проверка ответа викторины и промпт (в том числе запрет эмодзи).

import { describe, expect, it } from "vitest";

import {
    SEED_SCENES,
    GAP_FILL_FUNCTION_WORDS,
    patternBank,
    pickSeed,
    quizBank,
} from "./lessonCatalog.ts";
import { buildLessonPlan } from "./lessonPlan.ts";
import type { LessonPlan } from "./lessonPlan.ts";
import { buildSystemPrompt } from "./prompt.ts";
import type { Correction, Quiz } from "./contract.ts";
import {
    MAX_LESSON_TURNS,
    MONTHLY_TOKEN_BUDGET,
    WEAK_PATTERN_LIMIT,
    WORD_LIMITS,
    applyTurn,
    buildLessonState,
    buildStage,
    bumpTaskAttempts,
    fallbackQuiz,
    fallbackWordCard,
    gapFillTypeFor,
    lessonTurnsLeft,
    normalizeQuizAmbiguity,
    openTaskText,
    openTaskTranslation,
    producedWordIn,
    wrapSummary,
    pacingFor,
    patternQuiz,
    quizSentenceOf,
    quizWordIn,
    readLessonDocument,
    readLessonState,
    recordQuizOutcome,
    resolveLessonQuiz,
    stateRevFilter,
    toWordViews,
    tokensPerTurn,
    turnDirectives,
    turnsLeftFor,
    verifyQuizAnswer,
    wordDeadline,
    wordInText,
    wordTarget,
} from "./lessonState.ts";
import type {
    LessonState,
    LessonTurnInput,
    LessonWord,
    PendingTask,
    StageContext,
} from "./lessonState.ts";
import { TUTORS } from "../tutorCatalog.ts";

const PLAN: LessonPlan = buildLessonPlan({ level: "B1", mode: "speaking", locale: "ru" });

/** Состояние урока на нужном этапе: слова скрыты, остаток ходов задаётся тестом. */
function stateAt(turnsLeft: number, overrides: Partial<LessonState> = {}): LessonState {
    return {
        ...buildLessonState({
            level: "B1",
            mode: "speaking",
            locale: "ru",
            plan: PLAN,
            turnsLeft,
        }),
        ...overrides,
    };
}

/** Ход без ошибок и без ответа викторины: базовый случай для проверки расписаний. */
function turn(overrides: Partial<LessonTurnInput> = {}): LessonTurnInput {
    return {
        message: "I usually walk to work.",
        previousMessage: null,
        hasError: false,
        errorType: null,
        quizCorrect: null,
        introducedWord: null,
        recognizedWord: null,
        producedWord: null,
        pattern: null,
        quizSentence: null,
        tokens: 800,
        turnsLeft: 12,
        ...overrides,
    };
}

// ARCHITECT: вариационный селектор вынесен из класса символов: линтер считает комбинированный символ в классе
// опечаткой, хотя в эмодзи он идёт отдельной позицией.
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\u{FE0F}/u;

describe("pacing", () => {
    it("держит границы режимов: NORMAL при A >= R+4, TIGHT R+1..R+3, FINAL 1..R, LAST при A = 0", () => {
        // Слова не введены (5 штук) и правило не освоено: R = 5 + 2 = 7.
        expect(pacingFor(0, 5, false)).toBe("LAST");
        expect(pacingFor(7, 5, false)).toBe("FINAL");
        expect(pacingFor(8, 5, false)).toBe("TIGHT");
        expect(pacingFor(10, 5, false)).toBe("TIGHT");
        expect(pacingFor(11, 5, false)).toBe("NORMAL");
        // Освоенное правило снимает резерв в два хода: R = 1, поэтому один ход уже FINAL.
        expect(pacingFor(1, 1, true)).toBe("FINAL");
        expect(pacingFor(5, 1, true)).toBe("NORMAL");
    });

    it("остаток ходов — меньшее из цели урока и дневного лимита; исчерпанный бюджет останавливает урок", () => {
        // Цель урока (14 ходов) и остаток дня: ограничивают сообщения.
        expect(
            turnsLeftFor({
                messagesRemaining: 5,
                tokensMonth: 0,
                recent: [],
                targetTurns: 14,
                turnIndex: 0,
            })
        ).toBe(5);
        // Оценка расхода на ход сохраняется для отчёта, но урок больше не обрезается остатком бюджета.
        expect(tokensPerTurn([{ text: "a", tokens: 2000 }])).toBe(2400);
        expect(
            turnsLeftFor({
                messagesRemaining: 20,
                tokensMonth: MONTHLY_TOKEN_BUDGET,
                recent: [],
                targetTurns: 14,
                turnIndex: 0,
            })
        ).toBe(0);
        // Бюджет не исчерпан — ограничивают цель урока и остаток дня, а не токены.
        expect(
            turnsLeftFor({
                messagesRemaining: 20,
                tokensMonth: MONTHLY_TOKEN_BUDGET - 2400,
                recent: [{ text: "a", tokens: 2000 }],
                targetTurns: 14,
                turnIndex: 3,
            })
        ).toBe(11);
        // Бюджет плана Pro (5M) выше константы: расход 300k больше не обнуляет урок.
        expect(
            turnsLeftFor({
                messagesRemaining: 20,
                tokensMonth: MONTHLY_TOKEN_BUDGET,
                recent: [],
                targetTurns: 14,
                turnIndex: 0,
                monthlyBudget: 5_000_000,
            })
        ).toBe(14);
    });

    it("подпись ходов считает цель и остаток дня, а исчерпанный бюджет обнуляет счётчик", () => {
        const state = stateAt(20);

        expect(lessonTurnsLeft(state, 20, 1_000)).toBe(14);
        expect(lessonTurnsLeft(state, 5, 1_000)).toBe(5);
        expect(lessonTurnsLeft({ ...state, turn_index: 12 }, 20, 1_000)).toBe(2);
        expect(lessonTurnsLeft(state, 20, 0)).toBe(0);
    });

    it("лимиты слов хода выдаются по режиму и предупреждение звучит только при входе в TIGHT и FINAL", () => {
        expect(WORD_LIMITS.NORMAL).toEqual({ first: 40, follow: 50 });
        expect(turnDirectives(stateAt(20), 20).limits).toEqual(WORD_LIMITS.NORMAL);
        expect(turnDirectives(stateAt(8), 8).limits).toEqual(WORD_LIMITS.TIGHT);
        expect(turnDirectives(stateAt(3), 3).limits).toEqual(WORD_LIMITS.FINAL);
        expect(turnDirectives(stateAt(0), 0).limits).toEqual(WORD_LIMITS.LAST);

        // Вход в режим считается по прошлому ходу: в NORMAL предупреждения нет, в TIGHT и FINAL оно одно.
        const normal = { ...stateAt(20), pacing_mode: "NORMAL" as const };

        expect(turnDirectives(normal, 8).warning).toBe(true);
        expect(turnDirectives({ ...normal, pacing_mode: "TIGHT" }, 8).warning).toBe(false);
        expect(turnDirectives({ ...normal, pacing_mode: "TIGHT" }, 3).warning).toBe(true);
        expect(turnDirectives(stateAt(20), 20).warning).toBe(false);
    });
});

describe("расписание слов", () => {
    it("слово k не позже хода 2k, пятое — к девятому ходу", () => {
        expect([1, 2, 3, 4, 5].map(wordDeadline)).toEqual([2, 4, 6, 8, 9]);
        expect([1, 2, 3, 4, 5].map(wordTarget)).toEqual([1, 3, 5, 7, 9]);
    });

    it("все пять слов вводятся по расписанию, когда предыдущее освоено", () => {
        let state = stateAt(12);

        for (let index = 0; index < 9; index += 1) {
            const directives = turnDirectives(state, 12 - index);
            // ARCHITECT: ходы 2, 4 и 6 идут с ошибкой по правилу: слово на них вводится только по дедлайну.
            const hasError = index % 2 === 1 && index < 6;
            const introduced = directives.nextWord === null ? null : directives.nextWord.word;

            state = applyTurn(
                state,
                turn({
                    message: `Sentence number ${index}.`,
                    hasError,
                    errorType: hasError ? "form" : null,
                    introducedWord: introduced,
                    // Архитектура гейта: следующее слово ждёт recognized/produced предыдущего.
                    recognizedWord: introduced,
                    quizCorrect: introduced === null ? null : true,
                    turnsLeft: 12 - index,
                })
            );
        }

        expect(state.words.map((word) => word.status)).toEqual([
            "recognized",
            "recognized",
            "recognized",
            "recognized",
            "recognized",
        ]);
        // Расписание выполнено: следующего слова уже нет.
        expect(turnDirectives(state, 1).nextWord).toBeNull();
    });

    it("слово переносится, пока предыдущее не recognized или produced, а в FINAL и на дедлайне вводится без гейта", () => {
        const words = stateAt(20).words.map((word, index) =>
            index === 0 ? { ...word, status: "introduced" as const } : word
        );
        const blocked = {
            ...stateAt(20),
            stage: "S3" as const,
            turn_index: 1,
            next_word_due: 1,
            words,
        };

        // Предыдущее слово показано, но не освоено: до дедлайна слова следующее не вводится.
        expect(turnDirectives(blocked, 20).wordDue).toBe(false);
        expect(turnDirectives(blocked, 20).nextWord).toBeNull();

        // ARCHITECT: дедлайн ввода слова сильнее гейта предыдущего: к крайнему ходу слово вводится (§ ТЗ-29).
        expect(turnDirectives({ ...blocked, turn_index: 3 }, 20).wordDue).toBe(true);

        const recognized = {
            ...blocked,
            words: words.map((word, index) =>
                index === 0 ? { ...word, status: "recognized" as const } : word
            ),
        };

        expect(turnDirectives(recognized, 20).wordDue).toBe(true);

        // FINAL переносить слово уже некуда: гейт снимается.
        expect(turnDirectives(blocked, 3).wordDue).toBe(true);
    });

    it("wordInText видит слово только целиком и без учёта регистра", () => {
        expect(wordInText("tea", "I like tea.")).toBe(true);
        expect(wordInText("Tea", "we drink TEA daily")).toBe(true);
        expect(wordInText("tea", "I like teach")).toBe(false);
        expect(wordInText("go", "going home")).toBe(false);
    });
    it("сиды исключаются по последним урокам", () => {
        const first = pickSeed(0, []);
        const second = pickSeed(0, [first.id]);
        const third = pickSeed(0, [first.id, second.id]);

        expect(second.id).not.toBe(first.id);
        expect(third.id).not.toBe(first.id);
        expect(third.id).not.toBe(second.id);
    });

    it("статусы двигаются только вперёд: узнанное и употреблённое не возвращается", () => {
        let state = stateAt(12);
        const first = state.words[0]?.word ?? "";

        state = applyTurn(state, turn({ introducedWord: first }));
        state = applyTurn(state, turn({ recognizedWord: first, quizCorrect: true }));
        state = applyTurn(state, turn({ introducedWord: first }));

        expect(state.words[0]?.status).toBe("recognized");

        state = applyTurn(state, turn({ producedWord: first }));
        state = applyTurn(state, turn({ recognizedWord: first }));

        expect(state.words[0]?.status).toBe("produced");
    });

    it("блок слов итогового хода отдаёт слово, значение и статус", () => {
        const views = toWordViews(stateAt(3));

        expect(views).toHaveLength(5);
        expect(views[0]?.word).toBe(PLAN.targetWords[0]);
        expect(views[0]?.status).toBe("hidden");
        // Пример английской речи в блок не уходит: клиенту нужны слово, значение и статус.
        expect(JSON.stringify(views)).not.toContain('"example"');
    });
});

describe("этапы урока", () => {
    it("идёт S1 → S2 → S3 и не тратит ходы впустую", () => {
        let state = stateAt(20);

        state = applyTurn(state, turn({ message: "First sentence is here.", turnsLeft: 19 }));
        expect(state.stage).toBe("S2");
        state = applyTurn(state, turn({ message: "Second sentence is here.", turnsLeft: 18 }));
        expect(state.stage).toBe("S2");
        state = applyTurn(state, turn({ message: "Third sentence is here.", turnsLeft: 17 }));
        expect(state.stage).toBe("S3");
    });

    it("уходит в S5, когда правило освоено и все слова введены", () => {
        const ready = stateAt(20, {
            stage: "S3",
            turn_index: 5,
            words: stateAt(20).words.map((word) => ({ ...word, status: "introduced" as const })),
            rule: { correct_total: 3, correct_streak: 1, mastered: false, open_error: null },
        });
        const next = applyTurn(
            ready,
            turn({ message: "Another sentence is here.", turnsLeft: 19 })
        );

        expect(next.rule.mastered).toBe(true);
        expect(next.stage).toBe("S5");
    });

    it("S5 не завершает урок сам: закрепление идёт до последних ходов, итог — на последнем", () => {
        const review = stateAt(2, {
            stage: "S5",
            words: stateAt(2).words.map((word) => ({ ...word, status: "introduced" as const })),
        });
        const one = applyTurn(review, turn({ quizCorrect: true, turnsLeft: 2 }));

        expect(one.checks_done).toBe(1);
        expect(one.stage).toBe("S5");

        const two = applyTurn(one, turn({ quizCorrect: true, turnsLeft: 2 }));

        // Два верных ответа больше не завершают урок: пока есть ходы, идёт закрепление.
        expect(two.checks_done).toBe(2);
        expect(two.stage).toBe("S5");

        // Последний ход с остатком отправляет урок в итог и закрывает его: продления больше нет.
        const last = applyTurn(two, turn({ quizCorrect: true, turnsLeft: 1 }));

        expect(last.stage).toBe("S6");
        expect(last.closed).toBe(true);
        expect(last.wrap_offer).toBe(false);

        // Нулевой остаток тоже уводит урок в итог и закрывает его.
        const done = applyTurn(stateAt(20), turn({ turnsLeft: 0 }));

        expect(done.stage).toBe("S6");
        expect(done.closed).toBe(true);
    });

    it("жёсткий потолок 18 ходов отправляет урок в итог и задаёт LAST", () => {
        let state = stateAt(40);

        for (let index = 0; index < MAX_LESSON_TURNS; index += 1)
            state = applyTurn(
                state,
                turn({ message: `Sentence number ${index} is here.`, turnsLeft: 40 - index })
            );

        expect(state.turn_index).toBe(MAX_LESSON_TURNS);
        expect(state.stage).toBe("S6");
        expect(state.pacing_mode).toBe("LAST");
        expect(turnDirectives(state, 22).wrap).toBe(true);
    });
});

describe("метрики правила", () => {
    it("верное в другом предложении считается, повтор той же фразы — нет", () => {
        const once = applyTurn(stateAt(20), turn({ message: "I go to work by bus." }));

        expect(once.rule.correct_total).toBe(1);

        const repeat = applyTurn(
            once,
            turn({ message: "I go to work by bus.", previousMessage: "I go to work by bus." })
        );

        expect(repeat.rule.correct_total).toBe(1);

        const other = applyTurn(
            once,
            turn({ message: "She reads books at night.", previousMessage: "I go to work by bus." })
        );

        expect(other.rule.correct_total).toBe(2);
        expect(other.rule.correct_streak).toBe(2);
    });

    it("провал викторины не считается верным ходом, а правило осваивается по четырём верным", () => {
        const failed = applyTurn(stateAt(20), turn({ quizCorrect: false }));

        expect(failed.rule.correct_total).toBe(0);
        expect(failed.rule.correct_streak).toBe(0);

        let state = stateAt(20);

        for (let index = 0; index < 4; index += 1)
            state = applyTurn(state, turn({ message: `Sentence number ${index} is here.` }));

        expect(state.rule.correct_total).toBe(4);
        expect(state.rule.mastered).toBe(true);
    });

    it("третья повторная ошибка помечает паттерн слабым и возвращает урок в проверку", () => {
        let state = stateAt(20);

        for (let index = 0; index < 3; index += 1)
            state = applyTurn(
                state,
                turn({
                    message: `Wrong sentence number ${index} is here.`,
                    hasError: true,
                    errorType: "tense",
                    pattern: "Present Simple",
                })
            );

        expect(state.rule.open_error).toEqual({
            type: "tense",
            count: 3,
            pattern: "Present Simple",
        });
        expect(state.stage).toBe("S4");
        expect(state.weak_patterns).toEqual(["Present Simple"]);

        // Другая ошибка сбрасывает счётчик повторов: слабым помечается именно повторяющийся паттерн.
        const other = applyTurn(
            state,
            turn({
                message: "Another wrong sentence is here.",
                hasError: true,
                errorType: "order",
                pattern: "word order",
            })
        );

        expect(other.rule.open_error).toEqual({
            type: "order",
            count: 1,
            pattern: "word order",
        });
    });
});

describe("викторины", () => {
    const practice = stateAt(20, { stage: "S3", turn_index: 2 });

    it("обязательны не реже двух ходов из трёх при материале, после ошибки и никогда в WRAP", () => {
        // Материал обязательной викторины — показанное слово или открытая ошибка; скрытые слова не в счёт.
        const introduced = {
            ...practice,
            words: practice.words.map((word, index) =>
                index === 0 ? { ...word, status: "introduced" as const } : word
            ),
        };

        expect(turnDirectives({ ...introduced, turn_index: 0 }, 20).quizRequired).toBe(true);
        expect(turnDirectives({ ...introduced, turn_index: 1 }, 19).quizRequired).toBe(true);
        expect(turnDirectives({ ...introduced, turn_index: 2 }, 18).quizRequired).toBe(false);
        // S2 — уже урок с материалом: викторина обязательна и в разминке.
        expect(turnDirectives({ ...introduced, stage: "S2", turn_index: 1 }, 19).quizRequired).toBe(
            true
        );
        expect(turnDirectives({ ...practice, stage: "S2", turn_index: 1 }, 19).quizRequired).toBe(
            false
        );
        // Без материала (все слова hidden, открытой ошибки нет) обязательной викторины нет.
        expect(turnDirectives({ ...practice, turn_index: 0 }, 20).quizRequired).toBe(false);
        expect(turnDirectives(stateAt(20), 20).quizRequired).toBe(false);
        expect(turnDirectives(stateAt(0), 0).quizRequired).toBe(false);

        const broken = {
            ...practice,
            turn_index: 2,
            rule: {
                ...practice.rule,
                open_error: { type: "form" as const, count: 1, pattern: "Present Simple" },
            },
        };

        expect(turnDirectives(broken, 18).quizRequired).toBe(true);
    });

    it("S5 несёт проверочные задания, пока не собраны две проверки", () => {
        const material = stateAt(20, {
            stage: "S5",
            checks_done: 0,
            words: stateAt(20).words.map((word, index) =>
                index === 0 ? { ...word, status: "introduced" as const } : word
            ),
        });
        const open = turnDirectives(material, 20);

        // Две проверки впереди и материал есть: ход обязан нести проверочное задание по правилу.
        expect(open.checksLeft).toBe(2);
        expect(open.quizRequired).toBe(true);

        // Проверки собраны: проверочных заданий больше нет, репетитор ведёт к итогу.
        const done = turnDirectives({ ...material, checks_done: 2 }, 20);

        expect(done.checksLeft).toBe(0);
        expect(done.quizRequired).toBe(false);

        // Без материала (все слова скрыты) проверочного задания нет и в S5.
        expect(turnDirectives({ ...material, words: stateAt(20).words }, 20).quizRequired).toBe(
            false
        );
    });

    it("тип викторины берётся по виду ошибки, а третий повтор заменяется ротацией", () => {
        const mapped = (errorType: "tense" | "form" | "order"): string =>
            applyTurn(
                practice,
                turn({ message: `Wrong sentence about ${errorType}.`, hasError: true, errorType })
            ).next_activity_type;

        expect(mapped("tense")).toBe("choice");
        expect(mapped("form")).toBe("gap-fill");
        expect(mapped("order")).toBe("word-order");

        let state = practice;
        const types: string[] = [];

        for (let index = 0; index < 3; index += 1) {
            state = applyTurn(
                state,
                turn({
                    message: `Wrong sentence ${index} here.`,
                    hasError: true,
                    errorType: "tense",
                })
            );
            types.push(state.next_activity_type);
        }

        // Один тип не идёт три хода подряд: третий повтор заменён следующим в ротации.
        expect(types).toEqual(["choice", "choice", "gap-fill"]);
    });

    it("после трёх верных подряд просит собственное предложение, а проверка берёт тип из ротации", () => {
        let state = stateAt(20);

        for (let index = 0; index < 3; index += 1)
            state = applyTurn(state, turn({ message: `Sentence number ${index} is here.` }));

        expect(state.next_activity_type).toBe("sentence");

        const directives = turnDirectives(state, 17);

        expect(directives.activityType).toBe("sentence");
        expect(directives.quizType).not.toBe("sentence");
    });
});

describe("проверка ответа викторины сервером", () => {
    it("сверяет выбор, пропуск и порядок слов по сохранённому верному ответу", () => {
        const choice = {
            type: "choice" as const,
            prompt: "Pick one",
            options: [
                { id: "a", text: "go" },
                { id: "b", text: "went" },
            ],
            answerId: "b",
        };

        expect(verifyQuizAnswer(choice, "b")).toBe(true);
        expect(verifyQuizAnswer(choice, "a")).toBe(false);
        expect(
            verifyQuizAnswer(
                { type: "gap-fill", prompt: "No ___ needed.", answer: "went" },
                " Went "
            )
        ).toBe(true);
        expect(
            verifyQuizAnswer({ type: "gap-fill", prompt: "No ___ needed.", answer: "went" }, "go")
        ).toBe(false);
        expect(
            verifyQuizAnswer(
                {
                    type: "word-order",
                    prompt: "Put in order",
                    words: ["home", "went", "I"],
                    answer: "I went home",
                },
                "i WENT home."
            )
        ).toBe(true);
        // Проверять нечего: викторины в прошлом ходу не было.
        expect(verifyQuizAnswer(null, "b")).toBeNull();
    });
});

describe("fallback сервера", () => {
    it("карточка слова собирается из состояния урока", () => {
        const word = stateAt(20).words[2];
        const card = word === undefined ? null : fallbackWordCard(word);

        expect(card).toEqual({
            term: word?.word,
            translation: word?.meaning,
            context: word?.example,
        });
    });

    it("викторина собирается сама: знаменательное слово идёт в сборку, выбор — из банка, без эмодзи", () => {
        const base = stateAt(20);
        const state = {
            ...base,
            turn_index: 1,
            // ARCHITECT: дистракторы выбора — только показанные слова: скрытое слово в вариантах — спойлер
            // (§ ТЗ-29).
            words: base.words.map((word, index) =>
                index === 0 ? word : { ...word, status: "introduced" as const }
            ),
        };
        const word = state.words[0];

        expect(word).toBeDefined();

        if (word === undefined) return;

        const gap = fallbackQuiz(state, word, "gap-fill");
        const choice = fallbackQuiz(state, word, "choice");
        const order = fallbackQuiz(state, word, "word-order");

        // ARCHITECT: слово плана знаменательное, значит пропуск неоднозначен: сервер отдаёт сборку (§ ТЗ-22).
        expect(gap).toEqual(order);

        // Предложение берётся из банка слова, а не из примера карточки: спойлера нет (§7).
        if (order?.type !== "word-order") throw new Error("ожидалась сборка");

        expect(order.answer).not.toBe(word.example);
        expect(quizBank(word.word)).toContain(order.answer);

        if (choice?.type !== "choice") throw new Error("ожидался выбор");

        // Верный вариант стоит не первым: место задаёт номер хода, а не порядок слов в плане.
        expect(choice.answerId).toBe("b");
        expect(choice.options[1]?.text).toBe(word.word);
        expect(choice.options.find((option) => option.id === choice.answerId)?.text).toBe(
            word.word
        );
        expect(EMOJI.test(JSON.stringify([gap, choice, order]))).toBe(false);
    });

    it("пропуск однозначен только для служебного слова: иначе задание собирает предложение", () => {
        const state = stateAt(20);
        // Знаменательное слово: пропуск угадывается наугад, поэтому сервер отдаёт сборку предложения.
        const breakfast: LessonWord = {
            word: "breakfast",
            meaning: "завтрак",
            example: "My breakfast is always quick.",
            status: "introduced",
        };

        expect(fallbackQuiz(state, breakfast, "gap-fill")).toMatchObject({ type: "word-order" });

        // Служебное слово в пропуске восстанавливают по правилу: тип остаётся пропуском.
        expect(gapFillTypeFor("the", "gap-fill")).toBe("gap-fill");
        expect(gapFillTypeFor("is", "gap-fill")).toBe("gap-fill");
        expect(gapFillTypeFor("breakfast", "gap-fill")).toBe("word-order");
        expect(GAP_FILL_FUNCTION_WORDS.has("breakfast")).toBe(false);
        // Прочие типы викторины правило не трогает.
        expect(gapFillTypeFor("breakfast", "choice")).toBe("choice");
    });
});

describe("анти-спойлер викторины и слов", () => {
    /** Состояние, где карточкой показано только первое слово: остальные ещё скрыты. */
    function introducedFirst(): LessonState {
        const words = stateAt(20).words.map((word, index) =>
            index === 0 ? { ...word, status: "introduced" as const } : word
        );

        return stateAt(20, { words });
    }

    it("модельная викторина по скрытому слову заменяется серверной по введённому", () => {
        const state = introducedFirst();
        const hidden = state.words[1];
        const first = state.words[0];

        if (hidden === undefined || first === undefined) throw new Error("нужны слова");

        const modelQuiz: Quiz = {
            type: "gap-fill",
            prompt: "Fill in the gap: I ___ it every day.",
            answer: hidden.word,
        };
        const resolved = resolveLessonQuiz(state, modelQuiz, "gap-fill");

        // Викторина по скрытому слову не принимается: сервер собрал её по введённому слову.
        expect(resolved).not.toEqual(modelQuiz);
        expect(quizWordIn([first], resolved)).toBe(first.word);
    });

    it("предложение викторины не совпадает с примером карточки", () => {
        const state = introducedFirst();
        const word = state.words[0];

        if (word === undefined) throw new Error("нужно слово");

        const fromExample: Quiz = {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: word.example.split(" "),
            answer: word.example,
        };

        // Сборка из примера карточки отклоняется: сервер собирает другое предложение из банка.
        expect(resolveLessonQuiz(state, fromExample, "word-order")).not.toEqual(fromExample);
    });

    it("викторина снимается, когда введённых слов нет", () => {
        expect(resolveLessonQuiz(stateAt(20), null, "choice")).toBeNull();
    });

    it("предложение викторины не повторяется дважды в уроке", () => {
        const state = introducedFirst();
        const word = state.words[0];

        if (word === undefined) throw new Error("нужно слово");

        const bank = quizBank(word.word);
        const firstQuiz = fallbackQuiz(state, word, "gap-fill");

        if (firstQuiz === null) throw new Error("нужна викторина");

        const after = applyTurn(state, turn({ quizSentence: quizSentenceOf(firstQuiz) }));

        expect(after.used_quiz_sentences).toContain(quizSentenceOf(firstQuiz));

        const next = fallbackQuiz(after, word, "gap-fill");

        // Второе предложение банка отличается от первого: повтора в уроке нет.
        if (next === null) throw new Error("нужна викторина");
        expect(quizSentenceOf(next)).not.toBe(quizSentenceOf(firstQuiz));
        expect(bank.length).toBeGreaterThan(1);
    });

    it("упоминание слова в тексте не вводит его: статус двигает только карточка", () => {
        const state = stateAt(20);
        const term = state.words[0]?.word ?? "";

        // Слово упомянуто в реплике, но карточки не было: статус остаётся hidden.
        const mentioned = applyTurn(state, turn({ message: `I mention ${term} right here.` }));

        expect(mentioned.words[0]?.status).toBe("hidden");

        // Карточка слова переводит его в introduced.
        const shown = applyTurn(state, turn({ introducedWord: term }));

        expect(shown.words[0]?.status).toBe("introduced");
    });

    it("старое состояние без новых полей читается с дефолтами", () => {
        const legacy: Record<string, unknown> = { ...stateAt(20) };

        delete legacy.opening;
        delete legacy.used_quiz_sentences;

        const parsed = readLessonState(legacy);

        expect(parsed?.opening).toBeNull();
        expect(parsed?.used_quiz_sentences).toEqual([]);
    });

    it("fallback не просит повторить фразу", () => {
        const state = stateAt(20);
        const word = state.words[0];

        if (word === undefined) throw new Error("нужно слово");

        const types = ["gap-fill", "choice", "word-order"] as const;
        const text = JSON.stringify(
            types.map((type) => fallbackQuiz(state, word, type))
        ).toLowerCase();

        for (const ban of ["repeat", "copy", "say it again", "повтори"])
            expect(text).not.toContain(ban);
    });
});

describe("консолидация и терминальное состояние", () => {
    /** Урок, где правило почти освоено и все слова введены: ещё один верный ход даёт досрочную цель. */
    function nearGoal(): LessonState {
        return stateAt(20, {
            stage: "S3",
            turn_index: 5,
            words: stateAt(20).words.map((word) => ({ ...word, status: "introduced" as const })),
            rule: { correct_total: 3, correct_streak: 1, mastered: false, open_error: null },
        });
    }

    it("досрочная цель переводит урок в закрепление, а не в итог, и объявляется один раз", () => {
        const next = applyTurn(
            nearGoal(),
            turn({ message: "Another sentence is here.", turnsLeft: 19 })
        );

        expect(next.rule.mastered).toBe(true);
        expect(next.stage).toBe("S5");
        expect(next.closed).toBe(false);
        // Закрепление объявляется на входе в S5 — и больше не повторяется.
        expect(next.goal_announced).toBe(true);

        const after = applyTurn(next, turn({ message: "Next sentence is here.", turnsLeft: 18 }));

        expect(after.stage).toBe("S5");
        expect(after.goal_announced).toBe(true);
    });

    it("вторая повторная ошибка закрывает спор директивой closeArgument по тому же паттерну", () => {
        const base = stateAt(10, {
            stage: "S3",
            turn_index: 3,
            rule: { correct_total: 1, correct_streak: 0, mastered: false, open_error: null },
        });
        const once = {
            ...base,
            rule: {
                ...base.rule,
                open_error: { type: "form" as const, count: 1, pattern: "Present Simple" },
            },
        };
        const twice = {
            ...base,
            rule: {
                ...base.rule,
                open_error: { type: "form" as const, count: 2, pattern: "Present Simple" },
            },
        };

        expect(turnDirectives(once, 10).closeArgument).toBe(false);
        expect(turnDirectives(twice, 10).closeArgument).toBe(true);
        expect(turnDirectives(base, 10).closeArgument).toBe(false);
    });

    it("closeArgument срабатывает только по повтору того же паттерна, а не по одному виду ошибки", () => {
        const base = stateAt(10, { stage: "S3", turn_index: 3 });
        const sameFirst = applyTurn(
            base,
            turn({ message: "he go", hasError: true, errorType: "form", pattern: "Present Simple" })
        );
        const sameSecond = applyTurn(
            sameFirst,
            turn({
                message: "she go",
                hasError: true,
                errorType: "form",
                pattern: "Present Simple",
            })
        );

        expect(sameSecond.rule.open_error).toEqual({
            type: "form",
            count: 2,
            pattern: "Present Simple",
        });
        expect(turnDirectives(sameSecond, 10).closeArgument).toBe(true);

        // Разные паттерны одного вида: повтора нет, счётчик сбрасывается, спор не закрывается.
        const diffFirst = applyTurn(
            base,
            turn({ message: "he go", hasError: true, errorType: "form", pattern: "Present Simple" })
        );
        const diffSecond = applyTurn(
            diffFirst,
            turn({ message: "she go", hasError: true, errorType: "form", pattern: "третье лицо" })
        );

        expect(diffSecond.rule.open_error).toEqual({
            type: "form",
            count: 1,
            pattern: "третье лицо",
        });
        expect(turnDirectives(diffSecond, 10).closeArgument).toBe(false);
    });

    it("итоговый ход отдаёт слова один раз и закрывает урок навсегда", () => {
        const wrap = applyTurn(stateAt(1), turn({ turnsLeft: 0 }));

        expect(wrap.stage).toBe("S6");
        expect(wrap.closed).toBe(true);
        // Состояние закрыто: роутер отклоняет новые ходы до резерва квоты и до модели.
        expect(readLessonState({ ...wrap })?.closed).toBe(true);
    });

    it("итог S6 закрывает урок при любом остатке дня и бюджета: продления нет", () => {
        const s6 = stateAt(5, { stage: "S6" });

        // Ресурсы есть, но итоговый ход всё равно закрывает урок: офера закрепления больше не существует.
        const wrapped = applyTurn(s6, turn({ turnsLeft: 0, dailyRemaining: 3, budgetLeft: 1_000 }));

        expect(wrapped.stage).toBe("S6");
        expect(wrapped.closed).toBe(true);
        expect(wrapped.wrap_offer).toBe(false);

        // Исчерпанный бюджет и кончившиеся сообщения дня закрывают урок тем же итогом.
        const budgetGone = applyTurn(s6, turn({ turnsLeft: 3, dailyRemaining: 3, budgetLeft: 0 }));

        expect(budgetGone.closed).toBe(true);
        expect(budgetGone.wrap_offer).toBe(false);

        const messagesGone = applyTurn(
            s6,
            turn({ turnsLeft: 3, dailyRemaining: 0, budgetLeft: 1_000 })
        );

        expect(messagesGone.closed).toBe(true);
    });

    it("старое состояние без closed и goal_announced читается с дефолтами", () => {
        const legacy: Record<string, unknown> = { ...stateAt(20) };

        delete legacy.closed;
        delete legacy.goal_announced;

        const parsed = readLessonState(legacy);

        expect(parsed?.closed).toBe(false);
        expect(parsed?.goal_announced).toBe(false);
    });
});

describe("документ урока", () => {
    it("читает состояние из документа и терпит старую плоскую форму плана", () => {
        const state = stateAt(20);

        expect(readLessonDocument({ plan: PLAN, state })?.state).toEqual(state);

        // ARCHITECT: строку, записанную приветствием, читаем как план без состояния: прогресс не теряется.
        const legacy = readLessonDocument(PLAN);

        expect(legacy?.plan).toEqual(PLAN);
        expect(legacy?.state).toBeNull();
        expect(readLessonDocument({ plan: PLAN, extra: 1 })).toBeNull();
        expect(readLessonDocument(null)).toBeNull();
    });
});

// ARCHITECT: совместимость legacy-строки при конфликт-безопасной записи: урок без rev читается как rev 0, а
// фильтр обновления для rev 0 ловит и null, и 0 — первый ход после деплоя старый урок не теряет (§ ТЗ-31).
describe("совместимость ревизии состояния", () => {
    it("строка без rev читается как rev 0: legacy-урок не теряет прогресс", () => {
        const legacy: Record<string, unknown> = { ...stateAt(20) };

        delete legacy.rev;

        expect(readLessonState(legacy)?.rev).toBe(0);
    });

    it("при rev 0 фильтр ловит и null, и 0, а при rev > 0 — точную ревизию", () => {
        // Legacy-строка: обновление идёт через .or() и принимает и отсутствующую rev, и явный ноль.
        expect(stateRevFilter(0).legacy).toBe(true);
        expect(stateRevFilter(0).value).toBe("plan->state->>rev.is.null,plan->state->>rev.eq.0");

        // После первого хода строка защищена точной ревизией: параллельный писатель с прежней rev не пройдёт.
        expect(stateRevFilter(1)).toEqual({ legacy: false, value: "1" });
        expect(stateRevFilter(3)).toEqual({ legacy: false, value: "3" });
    });
});

// ARCHITECT: целостность состояния и честный счёт правила: длинный rule и четвёртый паттерн не сбрасывают урок,
// а не-ответы метрики не двигают (§ ТЗ-27).
describe("целостность состояния и честный счёт правила", () => {
    /** Практика без метрик: счёт правила растёт только от настоящих ответов. */
    function practice(): LessonState {
        return stateAt(20, { stage: "S3", turn_index: 3 });
    }

    it("длинный rule не ломает состояние: ключ счётчика обрезан до 120", () => {
        const pattern = "x".repeat(200);
        const next = applyTurn(
            practice(),
            turn({ message: "he go", hasError: true, errorType: "form", pattern })
        );
        const keys = Object.keys(next.pattern_counts);

        expect(keys).toHaveLength(1);
        expect(keys[0]?.length).toBe(120);
        // Строка состояния читается: урок с длинным rule не сбрасывается.
        expect(readLessonState({ ...next })).not.toBeNull();
    });

    it("четвёртый слабый паттерн вытесняет первый, список остаётся читаемым", () => {
        let state = stateAt(20, {
            stage: "S3",
            turn_index: 3,
            rule: {
                correct_total: 0,
                correct_streak: 0,
                mastered: false,
                open_error: { type: "form", count: 3, pattern: null },
            },
        });

        // ARCHITECT: паттерн помечается слабым на третьем ПОВТОРЕ того же паттерна (§ ТЗ-30): каждый паттерн
        // повторяется трижды, поэтому четвёртый вытесняет первый.
        for (const pattern of ["p1", "p2", "p3", "p4"])
            for (let repeat = 0; repeat < WEAK_PATTERN_LIMIT; repeat += 1)
                state = applyTurn(
                    state,
                    turn({ message: "he go", hasError: true, errorType: "form", pattern })
                );

        expect(state.weak_patterns).toEqual(["p2", "p3", "p4"]);
        for (const pattern of state.weak_patterns) expect(pattern.length).toBeLessThanOrEqual(120);
    });

    it("buildLessonState обрезает стартовые слабые паттерны до трёх по 120 символов", () => {
        const plan: LessonPlan = {
            ...PLAN,
            weakPatterns: ["e".repeat(300), "b", "c", "d", "f"],
        };
        const state = buildLessonState({
            level: "B1",
            mode: "speaking",
            locale: "ru",
            plan,
            turnsLeft: 20,
        });

        expect(state.weak_patterns).toHaveLength(3);
        for (const pattern of state.weak_patterns) expect(pattern.length).toBeLessThanOrEqual(120);
    });

    it("«не понял» и «ok» без ошибки и викторины метрики не двигают", () => {
        for (const message of ["не понял", "ok"]) {
            const next = applyTurn(practice(), turn({ message }));

            expect(next.rule.correct_total).toBe(0);
            expect(next.rule.correct_streak).toBe(0);
        }
    });

    it("двухсловная английская реплика и однословный верный ответ засчитываются", () => {
        const phrase = applyTurn(practice(), turn({ message: "I like my room" }));
        const short = applyTurn(practice(), turn({ message: "I cook." }));
        const answered = applyTurn(practice(), turn({ message: "b", quizCorrect: true }));

        expect(phrase.rule.correct_total).toBe(1);
        expect(phrase.rule.correct_streak).toBe(1);
        expect(short.rule.correct_total).toBe(1);
        expect(answered.rule.correct_total).toBe(1);
    });

    it("ошибка формы открывает ошибку и обнуляет серию", () => {
        const next = applyTurn(
            practice(),
            turn({ message: "he go", hasError: true, errorType: "form" })
        );

        expect(next.rule.open_error).toEqual({ type: "form", count: 1, pattern: null });
        expect(next.rule.correct_streak).toBe(0);
    });

    it("последний ход по цели закрывает урок с первого раза", () => {
        const next = applyTurn(
            stateAt(1, { stage: "S3", turn_index: 13, target_turns: 14 }),
            turn({ turnsLeft: 1, dailyRemaining: 5 })
        );

        expect(next.stage).toBe("S6");
        expect(next.closed).toBe(true);
        expect(next.wrap_offer).toBe(false);
    });

    it("ход до цели урок не завершает", () => {
        const next = applyTurn(stateAt(9, { stage: "S3", turn_index: 5 }), turn({ turnsLeft: 9 }));

        expect(next.stage).not.toBe("S6");
        expect(next.closed).toBe(false);
    });

    it("продление удалено из движка", async () => {
        const module = await import("./lessonState.ts");

        expect("extendLesson" in module).toBe(false);
    });
});

describe("промпт", () => {
    function promptFor(lesson: Parameters<typeof buildSystemPrompt>[0]["lesson"]): string {
        return buildSystemPrompt({
            tutor: TUTORS[0],
            mode: "speaking",
            level: "B1",
            explanationLocale: "ru",
            autoCorrection: true,
            history: [],
            message: "Hello",
            plan: PLAN,
            activity: "quick-choice",
            perk: null,
            lesson,
            turn: { phase: "awaiting_user", task: null, cyrillic: false, start: false },
        });
    }

    it("несёт LESSON_STATE, лимиты хода и запрет эмодзи", () => {
        const prompt = promptFor(turnDirectives(stateAt(3), 3));

        // S0 — служебный старт: первый ход урока всегда крючок S1.
        expect(prompt).toContain("LESSON_STATE: stage=S1");
        expect(prompt).toContain(`до ${WORD_LIMITS.FINAL.first} слов`);
        // ARCHITECT: вторая часть хода серверная: от модели followUp не требуется, поле всегда null (§ ТЗ-28).
        expect(prompt).toContain("followUp всегда null");
        expect(prompt).toContain("эмодзи запрещены");
        expect(prompt).toContain("Маркер обязателен всегда");
        expect(prompt).toContain("Похвала — не больше одного придаточного");
        // Раскрытия слова урока на первом ходу нет: оно живёт только в описании фишки последнего хода.
        expect(prompt).not.toContain("назови слово урока");
        expect(EMOJI.test(prompt)).toBe(false);
    });

    it("на итоговом ходу ветки wrap нет, а при closeArgument — без повторного разбора", () => {
        const practiceState = stateAt(20, { stage: "S3", turn_index: 1 });
        const practice = promptFor(
            turnDirectives(
                {
                    ...practiceState,
                    words: practiceState.words.map((word, index) =>
                        index === 0 ? { ...word, status: "introduced" as const } : word
                    ),
                },
                19
            )
        );

        expect(practice).toContain("обязан нести викторину типа");

        const wrap = promptFor(turnDirectives(stateAt(0), 0));

        // ARCHITECT: на итоговом ходу модель не вызывается, поэтому ветки wrap в промпте нет: ни подводки,
        // ни запрета вопросов, ни примера ответа — мёртвый код удалён (§ ТЗ-28).
        expect(wrap).not.toContain("Это последний ход урока");
        expect(wrap).not.toContain("Пример ответа для задания");

        const repeated = stateAt(10, {
            stage: "S3",
            rule: {
                correct_total: 1,
                correct_streak: 0,
                mastered: false,
                open_error: { type: "form", count: 2, pattern: "Present Simple" },
            },
        });
        const closing = promptFor(turnDirectives(repeated, 10));

        expect(closing).toContain("одной строкой признай факт");
        expect(closing).toContain("без повторного разбора правила");
    });
    describe("викторина по паттерну ошибки", () => {
        const state = stateAt(20, { turn_index: 1 });

        it("берёт задание нужного типа из серверного банка паттерна", () => {
            expect(patternQuiz(state, "article", "gap-fill")?.type).toBe("gap-fill");
            expect(patternQuiz(state, "past_simple", "choice")?.type).toBe("choice");
            expect(patternQuiz(state, "past_simple", "word-order")?.type).toBe("word-order");
        });

        it("пропуск со знаменательным словом из банка превращается в сборку предложения", () => {
            // ARCHITECT: у past_simple пропуск — «watched» (знаменательное слово): сервер отдаёт сборку.
            expect(patternQuiz(state, "past_simple", "gap-fill")?.type).toBe("word-order");
            expect(
                normalizeQuizAmbiguity({
                    type: "gap-fill",
                    prompt: "Fill in the gap: She ___ TV last night.",
                    answer: "watched",
                })?.type
            ).toBe("word-order");
            // Служебное слово остаётся пропуском, а задание без пропуска отклоняется.
            expect(
                normalizeQuizAmbiguity({
                    type: "gap-fill",
                    prompt: "Fill in the gap: She has ___ cat.",
                    answer: "a",
                })?.type
            ).toBe("gap-fill");
            expect(
                normalizeQuizAmbiguity({
                    type: "gap-fill",
                    prompt: "No gap here.",
                    answer: "watched",
                })
            ).toBeNull();
        });

        it("если задания нужного типа нет — берёт любое задание ключа", () => {
            const quiz = patternQuiz(state, "article", "sentence");

            expect(quiz).not.toBeNull();
            expect(patternBank("article")).toContain(quiz);
        });

        it("не повторяет показанное предложение и отдаёт null для неизвестного ключа", () => {
            const first = patternQuiz(state, "past_simple", "gap-fill");

            if (first === null) throw new Error("нужна викторина");

            const used = { ...state, used_quiz_sentences: [quizSentenceOf(first)] };

            expect(patternQuiz(used, "past_simple", "gap-fill")).not.toEqual(first);
            expect(patternQuiz(state, "unknown_key", "gap-fill")).toBeNull();
        });

        it("детерминирован: два прогона дают одно и то же задание", () => {
            expect(patternQuiz(state, "past_simple", "word-order")).toEqual(
                patternQuiz(state, "past_simple", "word-order")
            );
        });
    });
});
// ARCHITECT: открытую задачу хода пишет сервер по режиму урока: рамка и её перевод зависят от режима и уровня
// (§ ТЗ-9).
describe("открытая задача по режиму", () => {
    it("на собеседовании и в общем уроке ученик решает разные задачи", () => {
        const state = stateAt(20, { seed: "cooking-show", level: "A1" });
        const interview = turnDirectives({ ...state, mode: "interview" }, 20).frame;
        const general = turnDirectives({ ...state, mode: "general" }, 20).frame;

        expect(interview).toBe(
            "At a job interview, describe how you can choose a dish for the cooking show. I can ___."
        );
        expect(general).toBe(
            "Tell your team your plan to choose a dish for the cooking show. I want to ___."
        );
        expect(interview).not.toBe(general);
    });

    it("от выбора блюда до подачи развивает кулинарное шоу", () => {
        const state = stateAt(20, { seed: "cooking-show", mode: "general", level: "A1" });
        const start = turnDirectives({ ...state, turn_index: 2 }, 20);
        const middle = turnDirectives({ ...state, turn_index: 8 }, 20);
        const end = turnDirectives({ ...state, turn_index: 14 }, 20);

        expect(start.frame).toContain("choose a dish for the cooking show");
        expect(start.example).toContain("make tomato soup");
        expect(middle.frame).toContain("empty plate");
        expect(middle.example).toContain("add a spoonful of rice");
        expect(end.frame).toContain("show the judges");
        expect(end.example).toContain("serve the sauce on the side");
    });

    it("использует уже показанное слово, если оно подходит к эпизоду", () => {
        const state = stateAt(20, {
            seed: "newsroom",
            mode: "speaking",
            level: "A2",
            locale: "es",
            turn_index: 8,
        });
        const deadline = { word: "deadline", meaning: "fecha límite", example: "" };
        const frameWithStatus = (status: "introduced" | "hidden") =>
            turnDirectives(
                { ...state, words: [{ ...deadline, status }, ...state.words.slice(1)] },
                20
            );

        expect(frameWithStatus("introduced").frame).toContain("Use “deadline”.");
        expect(frameWithStatus("introduced").frameTranslation).toContain("Usa «deadline».");
        expect(frameWithStatus("hidden").frame).not.toContain("Use “deadline”.");
    });

    it("связывает задания с эпизодами всех сцен и сохраняет образец и перевод", () => {
        const first = new Set<string>();
        const state = stateAt(20, { level: "A1", mode: "speaking" });
        for (const { id } of SEED_SCENES) {
            const frames = new Set<string>();
            for (let turn_index = 0; turn_index < 18; turn_index++) {
                const task = turnDirectives({ ...state, seed: id, turn_index }, 20);
                if (turn_index === 0) first.add(task.frame.split(".")[0]!);
                expect(task.frame).toContain("___");
                expect(task.frame.length).toBeLessThanOrEqual(300);
                expect(task.frameTranslation).toMatch(/[а-я]/i);
                expect(task.example).not.toContain("___");
                frames.add(task.frame);
            }
            expect(frames.size).toBe(18);
        }
        expect(first.size).toBe(SEED_SCENES.length);
    });

    it("openTaskText отдаёт рамку без перевода, а openTaskTranslation — перевод для A1 и ru", () => {
        const a1 = buildLessonState({
            level: "A1",
            mode: "speaking",
            locale: "ru",
            plan: PLAN,
            turnsLeft: 20,
        });
        const directives = turnDirectives(a1, 20);

        // ARCHITECT: задание и перевод больше не склеиваются: рамка уходит полем task, перевод — taskTranslation.
        expect(openTaskText(directives)).toBe(directives.frame);
        expect(openTaskText(directives)).not.toContain("\n");
        expect(openTaskTranslation(directives, "ru")).toBe(directives.frameTranslation);
        expect(openTaskTranslation(directives, "ru")).not.toBeNull();

        const advanced = turnDirectives(stateAt(20), 20);
        expect(openTaskTranslation(advanced, "ru")).toBe(advanced.frameTranslation);
        expect(advanced.frameTranslation).not.toBeNull();
        expect(openTaskTranslation(directives, "en")).toBeNull();
    });
});

describe("сцена хода", () => {
    /** Задача-викторина выбора: карточка задания и ожидание choice. */
    const TASK: PendingTask = {
        kind: "quiz",
        messageId: "00000000-0000-4000-8000-000000000000",
        prompt: "Pick one",
        attempts: 0,
        quizType: "choice",
    };

    /** Викторина выбора: карточка задания и скрытый верный ответ до раскрытия. */
    const QUIZ: Quiz = {
        type: "choice",
        prompt: "Pick one",
        options: [
            { id: "a", text: "one" },
            { id: "b", text: "two" },
        ],
        answerId: "a",
    };

    /** Правка: фрагмент реплики ученика с правилом; смещений нет — их считает аннотация. */
    const CORRECTION: Correction = {
        fragment: "go to",
        rule: "Present Simple",
        examples: ["I go to work"],
        kind: "error",
        errorType: "tense",
    };

    /** Контекст хода по умолчанию: обычный ход без событий, заданий и правок. */
    function context(overrides: Partial<StageContext> = {}): StageContext {
        return {
            goal: "говорить свободнее",
            rule: "Present Simple",
            messagesLeft: 5,
            studentText: "I go to work.",
            corrections: [],
            quiz: null,
            vocabWord: null,
            pendingTask: null,
            moderation: false,
            wrapKind: null,
            revealed: false,
            quizCorrect: false,
            ruleMastered: false,
            hintsUsed: false,
            ...overrides,
        };
    }

    it("tutorEvent: приоритет moderation, wrap, greeting, reveal, correction, praise, task, hint, idle", () => {
        const started = stateAt(12, { turn_index: 0 });
        const mid = stateAt(12, { turn_index: 3 });

        expect(buildStage(mid, context({ moderation: true, wrapKind: "final" })).tutorEvent).toBe(
            "moderation"
        );
        expect(buildStage(mid, context({ wrapKind: "offer" })).tutorEvent).toBe("wrap");
        expect(buildStage(mid, context({ wrapKind: "final" })).tutorEvent).toBe("wrap");
        expect(buildStage(started, context({ revealed: true })).tutorEvent).toBe("greeting");
        expect(
            buildStage(mid, context({ revealed: true, corrections: [CORRECTION] })).tutorEvent
        ).toBe("reveal");
        expect(
            buildStage(mid, context({ corrections: [CORRECTION], quizCorrect: true })).tutorEvent
        ).toBe("correction");
        expect(buildStage(mid, context({ quizCorrect: true, pendingTask: TASK })).tutorEvent).toBe(
            "praise"
        );
        expect(buildStage(mid, context({ ruleMastered: true })).tutorEvent).toBe("praise");
        expect(buildStage(mid, context({ pendingTask: TASK, hintsUsed: true })).tutorEvent).toBe(
            "task"
        );
        expect(buildStage(mid, context({ hintsUsed: true })).tutorEvent).toBe("hint");
        expect(buildStage(mid, context()).tutorEvent).toBe("idle");
    });

    it("expects: none при паузе и итоге, choice/gap/order по викторине, иначе text", () => {
        const mid = stateAt(12, { turn_index: 3 });

        expect(buildStage(mid, context({ moderation: true })).expects).toBe("none");
        expect(buildStage(mid, context({ wrapKind: "final" })).expects).toBe("none");
        expect(buildStage(mid, context({ pendingTask: TASK })).expects).toBe("choice");
        expect(
            buildStage(mid, context({ pendingTask: { ...TASK, quizType: "gap-fill" } })).expects
        ).toBe("gap");
        expect(
            buildStage(mid, context({ pendingTask: { ...TASK, quizType: "word-order" } })).expects
        ).toBe("order");
        expect(buildStage(mid, context()).expects).toBe("text");
    });

    it("progress: completion в диапазоне 0..1, wordsLearned считает только produced", () => {
        const statuses = ["produced", "produced", "introduced", "hidden", "hidden"] as const;
        const words = stateAt(12).words.map((word, index) => ({
            ...word,
            status: statuses[index] ?? "hidden",
        }));
        const state = stateAt(12, { turn_index: 7, target_turns: 14, words });
        const stage = buildStage(
            state,
            context({ goal: "цель", rule: "правило", messagesLeft: 3 })
        );

        expect(stage.progress.goal).toBe("цель");
        expect(stage.progress.rule).toBe("правило");
        expect(stage.progress.completion).toBe(0.5);
        expect(stage.progress.wordsLearned).toBe(2);
        expect(stage.progress.messagesLeft).toBe(3);

        expect(buildStage(stateAt(12, { turn_index: 0 }), context()).progress.completion).toBe(0);
        expect(
            buildStage(stateAt(12, { turn_index: 30, target_turns: 14 }), context()).progress
                .completion
        ).toBe(1);
    });

    it("cards: скрытое слово не попадает, показанное слово даёт карточку", () => {
        const words = stateAt(12).words.map((word, index) => ({
            ...word,
            status: index === 0 ? ("hidden" as const) : ("introduced" as const),
        }));
        const state = stateAt(12, { words });

        const hidden = buildStage(
            state,
            context({ vocabWord: { term: words[0].word, translation: "x", context: "y" } })
        );
        const shown = buildStage(
            state,
            context({ vocabWord: { term: words[1].word, translation: "x", context: "y" } })
        );

        expect(hidden.cards.some((card) => card.kind === "word")).toBe(false);
        expect(shown.cards.some((card) => card.kind === "word")).toBe(true);
    });

    it("cards: верный ответ викторины скрыт до раскрытия и появляется после", () => {
        const state = stateAt(12, { turn_index: 3 });
        const hiddenCard = buildStage(state, context({ quiz: QUIZ, pendingTask: TASK })).cards.find(
            (card) => card.kind === "quiz"
        );
        const shownCard = buildStage(
            state,
            context({ quiz: QUIZ, pendingTask: TASK, revealed: true })
        ).cards.find((card) => card.kind === "quiz");

        expect(hiddenCard?.kind).toBe("quiz");
        expect(hiddenCard).not.toHaveProperty("answer");
        expect(shownCard).toHaveProperty("answer", "a");
    });

    it("карточка викторины несёт translation из quiz", () => {
        const state = stateAt(12, { turn_index: 3 });
        const translated = buildStage(
            state,
            context({ quiz: { ...QUIZ, translation: "Выбери вариант" }, pendingTask: TASK })
        ).cards.find((card) => card.kind === "quiz");
        const plain = buildStage(state, context({ quiz: QUIZ, pendingTask: TASK })).cards.find(
            (card) => card.kind === "quiz"
        );

        expect(translated).toMatchObject({ kind: "quiz", translation: "Выбери вариант" });
        expect(plain).toMatchObject({ kind: "quiz", translation: null });
    });

    it("annotation: спаны идут последовательно, correctionId совпадает с карточкой", () => {
        const state = stateAt(12, { turn_index: 3 });
        const corrections: Correction[] = [
            { ...CORRECTION, fragment: "go to" },
            { ...CORRECTION, fragment: "work" },
        ];
        const stage = buildStage(state, context({ studentText: "I go to work now.", corrections }));

        expect(
            stage.cards.filter((card) => card.kind === "correction").map((card) => card.id)
        ).toEqual(["c0", "c1"]);
        expect(stage.annotation?.text).toBe("I go to work now.");
        expect(stage.annotation?.spans).toEqual([
            { fragment: "go to", correctionId: "c0", start: 2, end: 7 },
            { fragment: "work", correctionId: "c1", start: 8, end: 12 },
        ]);
    });

    it("annotation: ненайденный фрагмент пропускается, без правок — null", () => {
        const state = stateAt(12, { turn_index: 3 });
        const missing = buildStage(
            state,
            context({
                studentText: "I go to work.",
                corrections: [{ ...CORRECTION, fragment: "zzz" }],
            })
        );

        expect(missing.annotation?.spans).toEqual([]);
        expect(buildStage(state, context()).annotation).toBeNull();
    });

    it("annotation: спан правки берётся по готовым start/end, порядок приоритета подчёркивание не сдвигает", () => {
        const state = stateAt(12, { turn_index: 3 });
        // Порядок карточек: c0 — форма («work»), c1 — лексика («go to»), но лексика стоит в реплике раньше.
        // Спан берётся по смещениям правки, а спаны сортируются по позиции (§ ТЗ-30).
        const corrections: Correction[] = [
            { ...CORRECTION, fragment: "work", errorType: "form", start: 8, end: 12 },
            { ...CORRECTION, fragment: "go to", errorType: "lexis", start: 2, end: 7 },
        ];
        const stage = buildStage(state, context({ studentText: "I go to work now.", corrections }));

        expect(
            stage.cards.filter((card) => card.kind === "correction").map((card) => card.id)
        ).toEqual(["c0", "c1"]);
        expect(stage.annotation?.spans).toEqual([
            { fragment: "go to", correctionId: "c1", start: 2, end: 7 },
            { fragment: "work", correctionId: "c0", start: 8, end: 12 },
        ]);
    });

    it("annotation: неверная пара смещений отбрасывается — фрагмент ищется подстрокой", () => {
        const state = stateAt(12, { turn_index: 3 });
        // Смещения указывают на чужой срез: подчёркивание берётся из поиска фрагмента, а не из пары.
        const wrong: Correction[] = [{ ...CORRECTION, fragment: "work", start: 0, end: 4 }];
        const stage = buildStage(
            state,
            context({ studentText: "I go to work now.", corrections: wrong })
        );

        expect(stage.annotation?.spans).toEqual([
            { fragment: "work", correctionId: "c0", start: 8, end: 12 },
        ]);
    });

    it("детерминирован: одинаковый вход даёт одинаковый выход", () => {
        const state = stateAt(12, { turn_index: 3 });
        const ctx = context({ quiz: QUIZ, pendingTask: TASK, corrections: [CORRECTION] });

        expect(buildStage(state, ctx)).toEqual(buildStage(state, ctx));
    });
});

// ARCHITECT: ТЗ-29 — попытку викторины двигает только оценённый промах, слово узнаётся по верному варианту,
// а метрики урока двигает ответ через /quiz-answer, а не ход.
describe("честные попытки и точное распознавание слова", () => {
    /** Задача-викторина выбора: по ней проверяется счётчик попыток. */
    const TASK: PendingTask = {
        kind: "quiz",
        messageId: "00000000-0000-4000-8000-000000000000",
        prompt: "Choose the right option",
        attempts: 0,
        quizType: "choice",
    };

    /** Слово урока с нужным статусом: значение и пример не важны для проверок движка. */
    function lessonWord(word: string, status: LessonWord["status"] = "hidden"): LessonWord {
        return { word, meaning: `значение ${word}`, example: `I use ${word} today.`, status };
    }

    it("bumpTaskAttempts двигает только счётчик задачи, а не очередь и фазу", () => {
        const state = stateAt(12, { pendingTask: TASK, tasks_since_choice: 2 });
        const bumped = bumpTaskAttempts(state, 1);

        expect(bumped.pendingTask?.attempts).toBe(1);
        // Свободный текст и служебный вопрос счётчика не двигают: его меняет только эта функция (§ ТЗ-29).
        expect(bumped.tasks_since_choice).toBe(2);
        expect(bumped.phase).toBe(state.phase);
        expect(bumped.pendingTask?.messageId).toBe(TASK.messageId);
    });

    it("recordQuizOutcome двигает правило, слово и проверки, но не номер хода", () => {
        const quiz: Quiz = {
            type: "choice",
            prompt: "Choose the right option: The ___ is Friday.",
            options: [
                { id: "a", text: "deadline" },
                { id: "b", text: "smooth" },
            ],
            answerId: "a",
        };
        const words = [lessonWord("deadline", "introduced"), lessonWord("smooth", "hidden")];
        const state = stateAt(12, { stage: "S5", words, turn_index: 5, checks_done: 0 });
        const after = recordQuizOutcome(state, quiz, true);

        expect(after.rule.correct_total).toBe(state.rule.correct_total + 1);
        expect(after.words.find((word) => word.word === "deadline")?.status).toBe("recognized");
        expect(after.checks_done).toBe(1);
        // Номер хода и остаток двигает только ход, а не ответ на уже выданную карточку (§ ТЗ-29).
        expect(after.turn_index).toBe(5);
        expect(after.turns_left).toBe(state.turns_left);
    });

    it("quizWordIn для choice берёт слово верного варианта, а не первое попавшееся", () => {
        const quiz: Quiz = {
            type: "choice",
            prompt: "Choose the right option: I ___ home.",
            options: [
                { id: "a", text: "go" },
                { id: "b", text: "went" },
            ],
            answerId: "b",
        };

        // Подпись задания и чужой вариант содержат «go», но узнанным становится слово верного ответа.
        expect(quizWordIn([lessonWord("go"), lessonWord("went")], quiz)).toBe("went");
    });

    it("quizWordIn для word-order берёт слово из предложения ответа", () => {
        const quiz: Quiz = {
            type: "word-order",
            prompt: "Put the words in the right order.",
            words: ["I", "went", "home"],
            answer: "I went home",
        };

        expect(quizWordIn([lessonWord("went"), lessonWord("home")], quiz)).toBe("went");
        expect(quizWordIn([lessonWord("brief")], quiz)).toBeNull();
    });

    it("выбор fallback не спойлерит скрытое слово: дистракторы — только показанные", () => {
        const deadline = lessonWord("deadline");
        const secret = lessonWord("secret");
        const noOthers = stateAt(20, { words: [deadline, secret] });

        // Показанных слов нет: дистракторов взять негде, поэтому выбора не собираем (§ ТЗ-29).
        expect(fallbackQuiz(noOthers, deadline, "choice")).toBeNull();

        const smooth = lessonWord("smooth", "introduced");
        const shown = stateAt(20, { words: [deadline, smooth, secret] });
        const quiz = fallbackQuiz(shown, deadline, "choice");

        if (quiz?.type !== "choice") throw new Error("ожидался выбор");

        const texts = quiz.options.map((option) => option.text);

        // Дистрактор — показанное слово, а скрытое в вариантах не светится (§ ТЗ-29).
        expect(texts).toContain("smooth");
        expect(texts).not.toContain("secret");
    });
});

// ARCHITECT: ревизия состояния и паттерн открытой ошибки — поля ТЗ-30: ревизия растёт при записи, а старая
// строка без них читается с дефолтами, поэтому прогресс урока не теряется.
describe("ревизия и паттерн открытой ошибки", () => {
    it("новое состояние несёт rev 0, а старая строка без rev читается как 0", () => {
        const state = stateAt(20);

        expect(state.rev).toBe(0);

        const legacy: Record<string, unknown> = { ...state };

        delete legacy.rev;

        expect(readLessonState(legacy)?.rev).toBe(0);
    });

    it("старая открытая ошибка без паттерна читается как pattern null и спор не закрывает", () => {
        const state = stateAt(20);
        const legacy: Record<string, unknown> = {
            ...state,
            rule: { ...state.rule, open_error: { type: "form", count: 2 } },
        };
        const parsed = readLessonState(legacy);

        expect(parsed?.rule.open_error).toEqual({ type: "form", count: 2, pattern: null });
        expect(turnDirectives(parsed ?? state, 20).closeArgument).toBe(false);
    });
});

it("не приписывает слову без карточки введение и употребление", () => {
    const state = stateAt(1);
    const word = { ...state.words[0]!, word: "decision", status: "hidden" as const };
    const text = "I made a decision.";
    expect(producedWordIn([word], text)).toBeNull();
    const recognized = applyTurn({ ...state, words: [word] }, turn({ recognizedWord: word.word }));
    expect(recognized.words[0]?.status).toBe("recognized");
    expect(wrapSummary(recognized)).toMatchObject({
        introduced: 0,
        produced: 0,
        producedWords: [],
    });
    const shown = applyTurn({ ...state, words: [word] }, turn({ introducedWord: word.word }));
    const used = applyTurn(shown, turn({ producedWord: producedWordIn(shown.words, text) }));
    expect(wrapSummary(used)).toMatchObject({
        introduced: 1,
        produced: 1,
        producedWords: [{ word: "decision" }],
    });
});
