// ARCHITECT: сбой модели — сырой JSON карточек в обычном тексте без маркера. Сервер вырезает объект до
// сохранения и до отдачи клиенту, а валидные карточки остаются рабочими (§16.8).

import { describe, expect, it } from "vitest";

import {
    CARDS_MARKER,
    QuizSchema,
    StageQuizCardSchema,
    extractCardsFromText,
    safeStreamPrefix,
    NEUTRAL_LINES,
    salvageCorrectionHints,
    salvageCorrectedMessage,
    sanitizeTutorProse,
    stripCodeFences,
    stripFieldLabels,
    stripProseTask,
    tutorReaction,
    stripSummary,
    stripDictionaryQuestion,
    stripPersonality,
} from "./contract.ts";

describe("safeStreamPrefix", () => {
    /** Дельты так, как их видит клиент: из накопленного буфера уходит только новая безопасная часть. */
    function streamed(chunks: readonly string[]): string {
        let raw = "";
        let safe = "";

        return chunks
            .map((chunk) => {
                raw += chunk;

                const next = safeStreamPrefix(raw);
                const delta = next.slice(safe.length);
                safe = next;

                return delta;
            })
            .join("");
    }

    it("при маркере дельты не содержат фигурных скобок", () => {
        const text = streamed(["Hi there.\n", CARDS_MARKER, '{"quiz":null,"followUp":"Next"}']);

        expect(text).toBe("Hi there.\n");
        expect(text).not.toContain("{");
    });

    it("при голом JSON дельты не содержат фигурных скобок", () => {
        const text = streamed(["Nice work.\n", '{"quiz":null,', '"followUp":"Next task"}']);

        expect(text).toBe("Nice work.\n");
        expect(text).not.toContain("{");
        expect(text).not.toContain("}");
    });

    it("обычный текст стримится полностью", () => {
        expect(streamed(["Just a ", "normal answer."])).toBe("Just a normal answer.");
    });
});

describe("extractCardsFromText", () => {
    it("маркер остаётся штатным путём", () => {
        const raw = `Hello there.\n${CARDS_MARKER}{"followUp":"Next task"}`;
        const cut = extractCardsFromText(raw);

        expect(cut.text).toBe("Hello there.");
        expect(cut.cardsJson).toBe('{"followUp":"Next task"}');
    });

    it("без маркера вырезает объект с ключом карточек", () => {
        const cut = extractCardsFromText(
            'Nice work.\n{"corrections":[],"followUp":"Describe your week"}'
        );

        expect(cut.text).toBe("Nice work.");
        expect(cut.cardsJson).toContain('"followUp"');
    });

    it("битый и чужой JSON вырезается, но карточек не даёт", () => {
        const broken = extractCardsFromText("Hi {broken} there");
        const foreign = extractCardsFromText('Hi {"answer":1} there');

        expect(broken.cardsJson).toBeNull();
        expect(broken.text).toBe("Hi there");
        expect(foreign).toEqual({ text: "Hi there", cardsJson: null });
    });

    it("не спотыкается о скобки внутри строк и не трогает текст без JSON", () => {
        const nested = extractCardsFromText('Hello {"followUp":"Use {braces} now"}');
        const plain = extractCardsFromText("Just a normal answer.");

        expect(nested.text).toBe("Hello");
        expect(nested.cardsJson).toBe('{"followUp":"Use {braces} now"}');
        expect(plain).toEqual({ text: "Just a normal answer.", cardsJson: null });
    });
});

describe("authorial prose filters", () => {
    it("stripProseTask вырезает задание, не трогает обычную реплику и на пустой даёт пустую строку", () => {
        expect(stripProseTask("Choose the correct option. Think carefully.")).toBe(
            "Think carefully."
        );
        expect(stripProseTask("You walked to work today.")).toBe("You walked to work today.");
        // ARCHITECT: пустой результат возвращается пустым: заглушку по локали подставляет sanitizeTutorProse (§ ТЗ-28).
        expect(stripProseTask("Pick the right answer.")).toBe("");
    });

    it("stripSummary вырезает подводящую фразу, не трогает обычную реплику и на пустой даёт пустую строку", () => {
        expect(stripSummary("To wrap up, we covered a lot. Let us continue.")).toBe(
            "Let us continue."
        );
        expect(stripSummary("Let us continue.")).toBe("Let us continue.");
        expect(stripSummary("In conclusion.")).toBe("");
    });

    it("stripDictionaryQuestion вырезает добавление в словарь, но не вопрос о значении слова", () => {
        expect(stripDictionaryQuestion("Add the word to your dictionary. Now use it.")).toBe(
            "Now use it."
        );

        // Вопрос о значении слова — нормальная проза репетитора, фильтр его не режет.
        const meaning = "What does this word mean? It delays things.";
        expect(stripDictionaryQuestion(meaning)).toBe(meaning);
        expect(stripDictionaryQuestion("Add it to your vocabulary.")).toBe("");
    });

    it("stripPersonality вырезает личные комментарии и не трогает функциональную реплику", () => {
        expect(stripPersonality("I am here to help you. Check the verb form.")).toBe(
            "Check the verb form."
        );

        const functional = "Check the verb form. Pay attention to tense.";
        expect(stripPersonality(functional)).toBe(functional);
    });

    it("sanitizeTutorProse чистит прозу и не трогает correctedMessage и варианты викторины", () => {
        const result = sanitizeTutorProse(
            "Choose the correct option. Look at the verb.",
            null,
            "ru"
        );

        expect(result.reply).toBe("Look at the verb.");
        expect(result.sanitizedProse).toBe(true);

        // correctedMessage и options — учебный контент: через фильтры прозы они не проходят, поэтому в
        // результате санитизации их нет, и они не искажаются.
        expect(result).not.toHaveProperty("correctedMessage");
        expect(result).not.toHaveProperty("options");
    });

    it("NEUTRAL_LINES содержит многоязычные нейтральные строки", () => {
        expect(NEUTRAL_LINES).toHaveLength(12);
        expect(NEUTRAL_LINES).toEqual(
            expect.arrayContaining([
                "I'll let you try it first.",
                "What would you say here?",
                "Déjalo ahí para que lo intentes primero.",
                "Скажи, как бы ты выразил это.",
            ])
        );
    });

    it("пустая после фильтра проза даёт нейтральную строку на языке объяснений", () => {
        const ru = sanitizeTutorProse("Choose the correct option.", null, "ru");
        const es = sanitizeTutorProse("Elige la opción correcta.", null, "es");

        // Русская заглушка и испанская заглушка — на языке ученика, а не первая английская строка.
        expect(ru.reply).toBe(NEUTRAL_LINES[9]);
        expect(es.reply).toBe(NEUTRAL_LINES[6]);
    });

    it("нейтральная проза «As a result…» и «It was good» больше не вырезается", () => {
        expect(stripSummary("As a result, the verb changes.")).toBe(
            "As a result, the verb changes."
        );
        expect(stripPersonality("It was good.")).toBe("It was good.");
    });
});

// ARCHITECT: спасатель correctedMessage читает только первое вхождение ключа и обрезает вход: большой битый ответ
// не тормозит ход (§16.8).
describe("salvageCorrectedMessage", () => {
    it("достаёт исправленное предложение из валидного и из битого блока", () => {
        expect(salvageCorrectedMessage('{"correctedMessage":"I went home."}')).toBe("I went home.");
        expect(
            salvageCorrectedMessage(
                '{"correctedMessage":"Yesterday I went home.","corrections":"oops"}'
            )
        ).toBe("Yesterday I went home.");
        expect(salvageCorrectedMessage('{"quiz":null}')).toBeNull();
        expect(salvageCorrectedMessage(null)).toBeNull();
    });

    it("на входе 10000 символов отрабатывает без катастрофического бэктрекинга", () => {
        const huge = `{"correctedMessage":"I went home.","pad":"${"a".repeat(10_000)}"}`;
        const started = Date.now();
        const salvaged = salvageCorrectedMessage(huge);

        expect(salvaged).toBe("I went home.");
        expect(Date.now() - started).toBeLessThan(1000);
    });
});

describe("salvageCorrectionHints", () => {
    it("оставляет валидные дословные правки, если соседняя карточка невалидна", () => {
        const cards = JSON.stringify({
            quiz: { unexpected: true },
            corrections: [
                { fragment: "goed", rule: "go → went", examples: ["I went home."] },
                { fragment: "yesterday", rule: "Past Simple", start: 5 },
                { fragment: "missing", rule: "Must be in source" },
            ],
        });

        expect(salvageCorrectionHints(cards, "I goed home yesterday.")).toEqual([
            expect.objectContaining({
                fragment: "goed",
                rule: "go → went",
                examples: ["I went home."],
                kind: "error",
                errorType: "form",
            }),
        ]);
    });

    it("отклоняет неизвестные correction-поля и несогласованные границы", () => {
        const cards = JSON.stringify({
            corrections: [
                { fragment: "goed", rule: "go → went", internal: "no" },
                { fragment: "goed", rule: "go → went", start: 0, end: 0 },
            ],
        });

        expect(salvageCorrectionHints(cards, "I goed home.")).toEqual([]);
    });

    it("возвращает не больше четырёх валидных hints и проверяет каждую границу", () => {
        const corrections = Array.from({ length: 5 }, (_, index) => ({
            fragment: `word${index}`,
            rule: `rule${index}`,
        }));

        expect(
            salvageCorrectionHints(JSON.stringify({ corrections }), "word0 word1 word2 word3 word4")
        ).toHaveLength(4);
    });

    it("отвергает отсутствующий, слишком большой и синтаксически битый JSON", () => {
        expect(salvageCorrectionHints(null, "I goed.")).toEqual([]);
        expect(salvageCorrectionHints("{".padEnd(4001, " "), "I goed.")).toEqual([]);
        expect(salvageCorrectionHints('{"corrections":[{"fragment":"goed"}', "I goed.")).toEqual(
            []
        );
        expect(salvageCorrectionHints(JSON.stringify({ corrections: "no" }), "I goed.")).toEqual(
            []
        );
    });
});

// ARCHITECT: код-фенсы — служебный мусор модели: строки ``` и подпись языка не должны доходить до ленты ни как
// проза, ни как текст после вырезания JSON, а карточки внутри блока извлекаются как обычно (§ ТЗ-18).
describe("код-фенсы и служебные строки", () => {
    it("stripCodeFences убирает строки ``` и строку json, не трогая текст", () => {
        expect(stripCodeFences('Nice work.\n```json\n{"followUp":"Next"}\n```')).toBe(
            'Nice work.\n{"followUp":"Next"}'
        );
        expect(stripCodeFences("```\nHello\n```")).toBe("Hello");
        expect(stripCodeFences("Line one.\njson\nLine two.")).toBe("Line one.\nLine two.");
        expect(stripCodeFences("Just prose.")).toBe("Just prose.");
    });

    it("ответ с ```json без маркера не оставляет fence-строк в прозе, а карточки извлекаются", () => {
        const cut = extractCardsFromText(
            'Nice work.\n```json\n{"followUp":"Describe your week"}\n```'
        );

        expect(cut.text).toBe("Nice work.");
        expect(cut.text).not.toContain("```");
        expect(cut.text).not.toContain("json");
        expect(cut.cardsJson).toContain('"followUp"');
    });

    it("«Исправь ошибку в предложении» вырезается из прозы", () => {
        expect(stripProseTask("Исправь ошибку в предложении. Look at the verb.")).toBe(
            "Look at the verb."
        );
        expect(stripProseTask("Исправь ошибку в предложении.")).toBe("");
    });
});

// ARCHITECT: кириллические и испанские границы слов: \b не различает буквы этих алфавитов, поэтому паттерны
// используют явные lookaround-границы — задание режется, а обратная связь нет (§ ТЗ-28).
describe("локальные границы слов в фильтрах прозы", () => {
    it("русское задание режется, а обратная связь не режется", () => {
        expect(stripProseTask("Выберите правильный вариант.")).toBe("");
        expect(stripProseTask("Это хороший ответ.")).toBe("Это хороший ответ.");
    });

    it("испанское задание режется", () => {
        expect(stripProseTask("Elige la opción correcta.")).toBe("");
    });

    it("декларативное «That option is correct» сохраняется, а вопрос вырезается", () => {
        expect(stripProseTask("That option is correct.")).toBe("That option is correct.");
        expect(stripProseTask("Which option is correct?")).toBe("");
    });

    it("пустая после фильтра проза для ru даёт русскую строку", () => {
        const ru = sanitizeTutorProse("Выберите правильный вариант.", null, "ru");

        expect(ru.reply).toBe(NEUTRAL_LINES[9]);
        expect(ru.sanitizedProse).toBe(true);
    });
});

// ARCHITECT: лейблы полей — служебный мусор модели: строки «FollowUp:», «Перевод задания:», «Translation:» не
// должны попадать ни в ленту, ни в сохранённое сообщение (§ ТЗ-9).
describe("лейблы полей и перевод задания", () => {
    it("stripFieldLabels вырезает лейблы и не трогает обычную прозу", () => {
        expect(stripFieldLabels("FollowUp: скажи иначе. Хорошая работа.")).toBe("Хорошая работа.");
        expect(stripFieldLabels("Хорошо. Перевод задания: расскажи о себе.")).toBe("Хорошо.");
        expect(stripFieldLabels("Nice work.\nTranslation: tell me more.")).toBe("Nice work.");
        expect(stripFieldLabels("You walked to work today.")).toBe("You walked to work today.");
        // Ответ без текста недопустим: одна строка-лейбл возвращается как есть.
        expect(stripFieldLabels("Перевод задания: расскажи о себе.")).toBe(
            "Перевод задания: расскажи о себе."
        );
    });

    it("QuizSchema принимает translation null и строку", () => {
        const base = { type: "gap-fill", prompt: "No ___ needed.", answer: "am" };

        expect(QuizSchema.safeParse({ ...base, translation: null }).success).toBe(true);
        expect(QuizSchema.safeParse({ ...base, translation: "Вставь слово" }).success).toBe(true);
    });

    it("StageQuizCardSchema требует translation", () => {
        const card = {
            kind: "quiz",
            id: "q1",
            active: true,
            quizType: "gap-fill",
            prompt: "No ___ needed.",
        };

        expect(StageQuizCardSchema.safeParse(card).success).toBe(false);
        expect(StageQuizCardSchema.safeParse({ ...card, translation: null }).success).toBe(true);
    });
});

describe("единственная задача сцены", () => {
    const current = "You are on a cooking show. Name something you need here. I need ___.";
    const previous = "You are on a cooking show. Say how you feel here. I feel ___ here.";
    it("оставляет обратную связь без второго вопроса и подсказанного ответа", () => {
        expect(
            tutorReaction(
                "You used the right tense. What does a neighbour do every day?",
                [current],
                "I need a knife."
            )
        ).toBe("You used the right tense.");
        expect(
            tutorReaction(
                "I feel good here. You are on a cooking show. Name something you need here. I need a knife. Let's talk about your morning. What do you eat for breakfast?",
                [current, previous],
                "I need a knife."
            )
        ).toBe("");
    });
    it("не возвращает исходную команду при пустом остатке и не портит объяснение", () => {
        for (const command of [
            "Name something you need.",
            "Tell me about your day.",
            "Что ты готовишь?",
            "¿Qué comes?",
            "Составь предложение.",
            "I need ___.",
        ]) {
            expect(tutorReaction(command, [], "")).toBe("");
        }
        expect(
            tutorReaction(
                "Use of the past tense is correct. Your verb agrees with the subject.",
                [],
                ""
            )
        ).toBe("Use of the past tense is correct. Your verb agrees with the subject.");
    });
});
