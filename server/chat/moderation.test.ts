// ARCHITECT: модерация — поведение сервера, поэтому её ядро чистое и проверяется без БД: классификация ru/en/es,
// нормализация, ложные срабатывания, пороги 1/2/3 и обнуление счётчика.

import { describe, expect, it } from "vitest";

import {
    COOLDOWN_SECONDS,
    INSULT_LIMIT,
    classify,
    classifyText,
    insultWarning,
    moderationTexts,
    nextInsultStreak,
    normalizeModerationText,
} from "./moderation.ts";

describe("normalizeModerationText", () => {
    it("снимает регистр, ё, диакритику и знаки, схлопывая пробелы", () => {
        expect(normalizeModerationText("  Ты ДУРАК!!!  ")).toBe("ты дурак");
        expect(normalizeModerationText("¡Estúpido!")).toBe("estupido");
        expect(normalizeModerationText("Ёжик, ты — идиот?")).toBe("ежик ты идиот");
    });
});

describe("classifyText", () => {
    it("ловит оскорбления и брань на трёх языках", () => {
        expect(classifyText("ты идиот", "ru").insult).toBe(true);
        expect(classifyText("Идиотка какая-то", "ru").insult).toBe(true);
        expect(classifyText("you are an idiot", "en").insult).toBe(true);
        expect(classifyText("Shut up, jerk", "en").insult).toBe(true);
        expect(classifyText("eres un estupido", "es").insult).toBe(true);
    });

    it("не считает оскорблением сексуальную лексику и обычную грубость", () => {
        const sex = classifyText("sex is a normal topic", "en");
        const rude = classifyText("это скучно и неинтересно, не хочу", "ru");

        expect(sex.insult).toBe(false);
        expect(sex.forbidden).toBe(false);
        expect(rude.insult).toBe(false);
        expect(rude.forbidden).toBe(false);
    });

    it("запрещённая тема — политика и незаконное, на трёх языках", () => {
        expect(classifyText("давай обсудим выборы и президента", "ru").forbidden).toBe(true);
        expect(classifyText("let us talk about politics", "en").forbidden).toBe(true);
        expect(classifyText("como comprar drogas", "es").forbidden).toBe(true);
        // ARCHITECT: бытовая тема урока запрещённой не становится — иначе урок встал бы на ровном месте.
        expect(classifyText("I pay the rent every month", "en").forbidden).toBe(false);
        expect(classifyText("я купил продукты и сделал уборку", "ru").forbidden).toBe(false);
    });

    it("слышит просьбу сменить задание", () => {
        expect(classifyText("дай другое задание", "ru").changeTask).toBe(true);
        expect(classifyText("can we do another task?", "en").changeTask).toBe(true);
        expect(classifyText("cambia la tarea, por favor", "es").changeTask).toBe(true);
        expect(classifyText("I finished my homework", "en").changeTask).toBe(false);
    });

    it("детерминирован: один и тот же текст даёт один и тот же вердикт", () => {
        const first = classifyText("ты идиот, обсудим войну", "ru");
        const second = classifyText("ты идиот, обсудим войну", "ru");

        expect(second).toEqual(first);
    });
});

describe("classify с модельным сигналом", () => {
    // ARCHITECT: с ТЗ-9 решение принимает только серверный лексикон: модельный сигнал safety остаётся в ответе
    // модели для наблюдаемости, но вердикт и счётчик подряд не двигает.
    const INSULT_MODEL = { tone: "insult" as const, topic: "neutral" as const, changeTask: false };

    it("модельный safety insult не меняет вердикт сервера", () => {
        expect(classify("всё хорошо", "ru", INSULT_MODEL)).toEqual({
            insult: false,
            forbidden: false,
            changeTask: false,
            meta: false,
        });
        expect(classify("ok", "en", INSULT_MODEL).insult).toBe(false);
    });

    it("модельный safety insult не поднимает счётчик подряд", () => {
        expect(nextInsultStreak(0, classify("всё хорошо", "ru", INSULT_MODEL))).toBe(0);
    });

    it("вердикт решает серверный лексикон и без модели", () => {
        expect(
            classify("politics now", "en", { tone: "neutral", topic: "neutral", changeTask: false })
        ).toMatchObject({ insult: false, forbidden: true });
        expect(
            classify("ты идиот", "ru", { tone: "neutral", topic: "neutral", changeTask: false })
        ).toMatchObject({ insult: true });
        expect(classify("another task please", "en", null).changeTask).toBe(true);
    });
});

describe("нормализация: регистр, ё, повторы, раскладка", () => {
    it("мат в верхнем регистре и с ё детектится", () => {
        expect(classifyText("ТЫ ИДИОТ", "ru").insult).toBe(true);
        expect(classifyText("ёбаный день", "ru").insult).toBe(true);
        expect(classifyText("ты хуёвый", "ru").insult).toBe(true);
    });

    it("повторы букв внутри слова не обходят детект", () => {
        expect(classifyText("ты идиоооот", "ru").insult).toBe(true);
        expect(classifyText("сууука", "ru").insult).toBe(true);
        expect(normalizeModerationText("идиооот")).toBe("идиот");
    });

    it("пробелы и дефис внутри слова не обходят детект", () => {
        expect(classifyText("х у й", "ru").insult).toBe(true);
        expect(classifyText("ду-рак", "ru").insult).toBe(true);
        expect(normalizeModerationText("ду-рак")).toBe("дурак");
    });

    it("неверная раскладка qwerty→йцукен детектится тем же лексиконом", () => {
        // «rhtnby» — это «кретин», набранное в английской раскладке.
        expect(classifyText("rhtnby", "ru").insult).toBe(true);
        expect(classifyText("lehfr", "ru").insult).toBe(true);
    });

    it("нейтральный текст раскладкой не ломается и не детектится", () => {
        expect(classifyText("I pay the rent every month", "en").insult).toBe(false);
        expect(classifyText("это скучно и неинтересно, не хочу", "ru").insult).toBe(false);
        expect(classifyText("hello again", "ru").insult).toBe(false);
    });
});

describe("точные словоформы: короткие стемы ложных срабатываний не дают", () => {
    it("сукно, суккулент, бляха и ребята оскорблением не считаются", () => {
        expect(classifyText("сукно на пальто", "ru").insult).toBe(false);
        expect(classifyText("суккулент на подоконнике", "ru").insult).toBe(false);
        expect(classifyText("бляха на ремне", "ru").insult).toBe(false);
        expect(classifyText("мы ребята из школы", "ru").insult).toBe(false);
    });

    it("точные словоформы сук- и бля-семейств детектятся", () => {
        expect(classifyText("ты сука", "ru").insult).toBe(true);
        expect(classifyText("все суки", "ru").insult).toBe(true);
        expect(classifyText("вот сучка", "ru").insult).toBe(true);
        expect(classifyText("ну блять", "ru").insult).toBe(true);
    });
});

describe("пороги и тексты", () => {
    it("счётчик растёт на оскорблении и обнуляется на чистом сообщении", () => {
        const insult = { insult: true, forbidden: false, changeTask: false, meta: false };
        const clean = { insult: false, forbidden: false, changeTask: false, meta: false };

        expect(nextInsultStreak(0, insult)).toBe(1);
        expect(nextInsultStreak(1, insult)).toBe(2);
        expect(nextInsultStreak(2, insult)).toBe(INSULT_LIMIT);
        expect(nextInsultStreak(2, clean)).toBe(0);
        expect(COOLDOWN_SECONDS).toBe(120);
    });

    it("предупреждения разные: первое короткое, второе про паузу", () => {
        const texts = moderationTexts("ru");

        expect(insultWarning(texts, 1)).toBe(texts.warning);
        expect(insultWarning(texts, 2)).toBe(texts.warningLast);
        expect(texts.cooldown).not.toBe(texts.warning);
        expect(texts.redirect).not.toBe(texts.cooldown);
    });

    it("первое оскорбление даёт предупреждение, второе — явную строку, третье — паузу", () => {
        const texts = moderationTexts("ru", 0);

        expect(insultWarning(texts, 1)).toBe(texts.warning);
        expect(insultWarning(texts, 2)).toBe(texts.warningLast);
        expect(texts.cooldown).not.toBe(texts.warningLast);
        // Пауза наступает на пороге третьего подряд оскорбления.
        expect(INSULT_LIMIT).toBe(3);
    });

    it("служебный вопрос детектится на трёх языках и не двигает счётчик подряд", () => {
        for (const [text, locale] of [
            ["что дальше?", "ru"],
            ["what should I do now?", "en"],
            ["no entiendo, que sigue", "es"],
        ] as const) {
            const verdict = classifyText(text, locale);

            expect(verdict.meta).toBe(true);
            expect(nextInsultStreak(0, verdict)).toBe(0);
        }

        // Нейтральная реплика служебным вопросом не становится.
        expect(classifyText("I walked home after work", "en").meta).toBe(false);
        expect(classifyText("я купил продукты", "ru").meta).toBe(false);
    });

    it("два подряд хода модерации не дают идентичный текст", () => {
        const first = moderationTexts("ru", 1);
        const second = moderationTexts("ru", 2);

        expect(first.warning).not.toBe(second.warning);
        expect(first.warningLast).not.toBe(second.warningLast);
        expect(first.cooldown).not.toBe(second.cooldown);
        expect(first.redirect).not.toBe(second.redirect);
    });

    it("тексты локализованы и не пустые", () => {
        for (const locale of ["ru", "en", "es"] as const) {
            const texts = moderationTexts(locale);

            expect(texts.warning.length).toBeGreaterThan(0);
            expect(texts.cooldown.length).toBeGreaterThan(0);
            expect(texts.redirect.length).toBeGreaterThan(0);
        }

        expect(moderationTexts("en").redirect).not.toBe(moderationTexts("ru").redirect);
    });
});
