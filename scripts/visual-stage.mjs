// ARCHITECT: визуальная проверка сцены урока: восемь состояний мок-режима (?mockStage=0..7) на desktop и
// mobile, по два кадра с интервалом 500 ms. Гейт падает, если состояние не отрисовалось, на 360 есть
// горизонтальный скролл, волна не видна в thinking и listening, кадры идентичны там, где движение
// обязательно, или в консоли браузера есть ошибки. Отдельный кадр держит одну ось центра персонажа и реплики.
// Фикстура ?mockStage=8 (задание выбора, уже отвеченное верно) обслуживает проверки единого хрома и bloom
// верного ответа (§ ТЗ-20).
// Скриншоты складываются в .visual/ (каталог в .gitignore).

import { mkdirSync } from "node:fs";

import { expect, test } from "@playwright/test";

const SESSION_ID = "8f1c2e5a-1c3b-4d2e-9a7f-2b6c4d8e0a11";

// ARCHITECT: индекс -> состояние персонажа (см. MOCK_STAGE_TURNS в src/hooks/useChat.ts).
const STATES = [
    { index: 0, name: "listening", wave: 1, cards: 0 },
    // ARCHITECT: очередь показывает одну карточку за раз: в состоянии correcting сначала идёт разбор.
    { index: 1, name: "correcting", wave: 1, cards: 1 },
    { index: 2, name: "listening-word", wave: 1, cards: 1 },
    { index: 3, name: "idle", wave: 1, cards: 1 },
    { index: 4, name: "praised", wave: 1, cards: 0 },
    // ARCHITECT: индекс 5 несёт карточку choice (payload фикстуры), поэтому в состоянии одна карточка.
    { index: 5, name: "concerned", wave: 1, cards: 1 },
    { index: 6, name: "paused", wave: 1, cards: 0 },
    { index: 7, name: "thinking", wave: 1, cards: 0 },
];

// ARCHITECT: движение обязательно в этих состояниях: кольца, дыхание и одноразовые реакции (кивок, наклон).
const MOTION_STATES = new Set([
    "listening",
    "listening-word",
    "thinking",
    "praised",
    "correcting",
    "concerned",
]);

mkdirSync(".visual", { recursive: true });

// ARCHITECT: масштаб по Y из computed transform: у matrix(a, b, c, d, e, f) это d, у «none» — единица.
function scaleYOf(transform) {
    const values = transform
        .match(/matrix\(([^)]+)\)/)?.[1]
        .split(",")
        .map(Number);

    return values?.[3] ?? 1;
}

for (const state of STATES) {
    test(`сцена: ${state.name}`, async ({ page }, testInfo) => {
        const consoleErrors = [];

        page.on("console", (message) => {
            if (message.type() === "error") consoleErrors.push(message.text());
        });
        page.on("pageerror", (error) => consoleErrors.push(String(error)));

        await useMockUser(page);

        await page.goto(`/app/chat/${SESSION_ID}?mockStage=${state.index}`);

        // Репетитор присутствует (role=img с именем репетитора), карточки колонки — по состоянию сцены.
        await expect(page.getByRole("img").first()).toBeVisible();
        await expect(page.getByTestId("stage-card")).toHaveCount(state.cards);

        // Горизонтального скролла быть не должно ни на 1280, ни на 360.
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );

        expect(overflow).toBeLessThanOrEqual(1);

        const wave = page.getByTestId("presence-wave");

        // Волна-эхо одна во всех состояниях: контур силуэта не размножается в кольца и точки.
        await expect(wave).toHaveCount(state.wave);

        await page.waitForTimeout(300);

        const thinkingWaves = page.getByTestId("thinking-waves");
        await expect(thinkingWaves).toHaveCount(state.name === "thinking" ? 1 : 0);
        if (state.name === "thinking") {
            await expect(thinkingWaves).toBeVisible();
            const line = thinkingWaves.locator("path").first();
            const before = await line.getAttribute("d");
            expect(
                await line.evaluate((node) => Number(getComputedStyle(node).strokeOpacity))
            ).toBeGreaterThan(0.05);
            await expect.poll(() => line.getAttribute("d")).not.toBe(before);

            // ARCHITECT: прищур — состояние, а не качели: глаза сжаты по Y (d < 0.9) и стоят на месте.
            // Две пробы через 300 ms: сжатие обязано быть тем же самым, а не качаться.
            const eyes = () => page.getByTestId("reaction-layer").locator(".mo-eyes").first();
            const eyesTransform = () =>
                eyes().evaluate((node) => window.getComputedStyle(node).transform);
            const squint = await eyesTransform();

            expect(scaleYOf(squint), "глаза в thinking не прищурены").toBeLessThan(0.9);

            await page.waitForTimeout(300);

            expect(await eyesTransform(), "прищур в thinking качается").toBe(squint);

            // ARCHITECT: прищур морфится 200 ms: правило .mo-eyes из index.css должно держать transform в
            // transition-property, иначе морфа сжатия нет (§ ТЗ-31).
            const transitionProperty = await eyes().evaluate(
                (node) => window.getComputedStyle(node).transitionProperty
            );

            expect(transitionProperty, "у .mo-eyes нет transform в transition-property").toContain(
                "transform"
            );

            // ARCHITECT: в reduced-motion блобатар рендерится статичной картинкой, поэтому тот же прищур
            // проверяется по классу обёртки: сжатие остаётся состоянием, а перехода (transition) нет.
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.reload();
            await expect(page.getByTestId("reaction-layer")).toBeVisible();

            const squinted = page
                .getByTestId("reaction-layer")
                .locator('[class*="[&_.mo-eyes]"]')
                .first();

            await expect(squinted).toHaveClass(/transform:scaleY\(0\.55\)/);
            expect(await squinted.getAttribute("class")).not.toContain("transition-transform");

            await page.emulateMedia({ reducedMotion: null });
            await page.reload();
            await expect(page.getByTestId("reaction-layer")).toBeVisible();
        } else {
            // Волна видна всегда: покой и listening дышат тихо (ярче нуля).
            const opacity = await wave
                .first()
                .evaluate((node) => Number(window.getComputedStyle(node).opacity));

            expect(opacity, `волна в ${state.name} не видна`).toBeGreaterThan(0.03);
        }

        const prefix = `${testInfo.project.name}-${state.name}`;
        const first = await page.screenshot({
            path: `.visual/${prefix}-a.png`,
            fullPage: true,
        });

        await page.waitForTimeout(500);

        const second = await page.screenshot({
            path: `.visual/${prefix}-b.png`,
            fullPage: true,
        });

        if (MOTION_STATES.has(state.name)) {
            expect(
                first.equals(second),
                `кадры ${prefix} идентичны, хотя движение обязательно`
            ).toBe(false);
        }

        expect(consoleErrors).toEqual([]);
    });
}

// ARCHITECT: одна ось центра: персонаж (role=img) и блок реплики стоят на одной вертикальной оси колонки сцены,
// а текст реплики выровнен по левому краю центрированного блока max-w-prose (§1, § ТЗ-16).
test("ось центра: персонаж по центру реплики", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    const tutor = page.getByRole("img").first();
    const reply = page.getByText("Almost. Look at the verb form and fill the gap.", {
        exact: true,
    });

    await expect(tutor).toBeVisible();
    await expect(reply).toBeVisible();

    const tutorBox = await tutor.boundingBox();
    const replyBox = await reply.boundingBox();

    expect(tutorBox).not.toBeNull();
    expect(replyBox).not.toBeNull();

    // Центры X персонажа и блока реплики различаются не более чем на 2 px: одна ось центра.
    expect(
        Math.abs(tutorBox.x + tutorBox.width / 2 - (replyBox.x + replyBox.width / 2))
    ).toBeLessThanOrEqual(2);

    // Реплика выровнена по левому краю блока, а не по центру.
    expect(await reply.evaluate((node) => window.getComputedStyle(node).textAlign)).toBe("left");

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-typography.png`,
        fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: мок-пользователь, язык и решение о согласии кладутся в localStorage до первого кадра: /app/*
// стоит за ProtectedRoute, подписи полосы и композера проверяются по словарю (иначе браузер Playwright даёт en),
// а баннер согласия перекрывает композер и мешает клику по полю.
async function useMockUser(page) {
    await page.addInitScript(() => {
        window.localStorage.setItem(
            "blobus-auth",
            JSON.stringify({
                state: { user: { id: "u1", email: "u1@example.test" } },
                version: 0,
            })
        );
        window.localStorage.setItem("blobus-lang", "ru");
        window.localStorage.setItem(
            "blobus-consent",
            JSON.stringify({ state: { analytics: false, decidedAt: 1 }, version: 0 })
        );
        // ARCHITECT: dev-панель наблюдаемости (aside.fixed, z-50) — артефакт dev-сборки, а не сцена: в нижнем
        // левом углу mobile она перекрывает карточку и ловит клик. В гейте сцены её скрываем.
        const hideDevPanel = () => {
            const style = document.createElement("style");
            style.textContent = "aside.fixed{display:none !important}";
            (document.head ?? document.documentElement).appendChild(style);
        };

        if (document.head) hideDevPanel();
        else document.addEventListener("DOMContentLoaded", hideDevPanel, { once: true });
    });
}

function collectErrors(page) {
    const errors = [];

    page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    return errors;
}

async function horizontalOverflow(page) {
    return page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
}

// ARCHITECT: computed color в Chromium сериализуется как oklab из-за color-mix Tailwind v4; canvas-пиксель
// даёт компоненты независимо от формата сериализации. Невалидный цвет оставит fillStyle чёрным и проверка
// упадёт — молчаливого пропуска нет.
async function borderPixel(locator) {
    return locator.evaluate((node) => {
        const value = getComputedStyle(node).borderTopColor;
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return { r: data[0], g: data[1], b: data[2], a: data[3], raw: value };
    });
}

test("полоса: три блока и остаток сообщений", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    // Надпись остатка сообщений — новая: старая говорила про «сообщений сегодня».
    await expect(page.getByText("сообщений осталось")).toBeVisible();
    // У сцены нет скелетона ни в одном состоянии: загрузку показывает сам персонаж.
    await expect(page.getByTestId("stage-skeleton")).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    await page.screenshot({ path: `.visual/${testInfo.project.name}-strip.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

test("поле ввода: покой и фокус", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=0`);

    const field = page.getByRole("textbox").first();

    await expect(field).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    await page.screenshot({
        path: `.visual/${testInfo.project.name}-composer-rest.png`,
        fullPage: true,
    });

    // ARCHITECT: фокус ставим программно (focus, не click): на мобильной раскладке поле прижато к низу и
    // перекрыто служебными слоями, а проверяется здесь вид поверхности при фокусе, а не попадание пальцем.
    await field.focus();
    await page.screenshot({
        path: `.visual/${testInfo.project.name}-composer-focus.png`,
        fullPage: true,
    });

    // ARCHITECT: служебных подсказок и быстрых промптов у поля нет: фокус их не показывает (§ ТЗ-11).
    await expect(page.getByText("Объясни это правило")).toHaveCount(0);
    await expect(page.getByText("Enter — отправить, Shift+Enter — новая строка")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
});

test("карточки матовые", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    // ARCHITECT: цветных подложек статусов в разметке сцены больше нет — ни indigo, ни amber.
    // Очередь показывает одну карточку за раз: сначала идёт разбор.
    const cards = page.getByTestId("stage-card");

    await expect(cards).toHaveCount(1);

    await expect(page.locator('[class*="indigo"], [class*="amber"]')).toHaveCount(0);

    // ARCHITECT: поверхность карточки матовая: граница — белая с низкой альфой из палитры проекта, а не
    // акцентная. Компоненты берём из canvas-пикселя: computed color приходит как oklab из-за color-mix Tailwind v4.
    const surface = cards.first().locator(":scope > *").first();
    const color = await borderPixel(surface);

    expect(color).not.toBeNull();
    expect(color.r >= 250 && color.g >= 250 && color.b >= 250).toBe(true);
    expect(color.a >= 10 && color.a <= 16).toBe(true);

    // ARCHITECT: тихое «Понятно» у разбора — тач-таргет не меньше 44 px.
    const understood = page.getByTestId("stage-card-understood");

    await expect(understood).toBeVisible();
    expect(await understood.evaluate((node) => node.offsetHeight)).toBeGreaterThanOrEqual(44);

    // ARCHITECT: негативный кейс: акцентная граница не проходит проверку палитры (компоненты не белые либо
    // альфа вне 10..16) — значит проверка не «зелёная всегда». Узел живёт только внутри пробы и удаляется.
    await page.evaluate(() => {
        const probe = document.createElement("div");
        probe.id = "palette-probe";
        probe.className = "border border-indigo-400/20";
        document.body.appendChild(probe);
    });

    const probe = await borderPixel(page.locator("#palette-probe"));

    expect(probe).not.toBeNull();
    expect(
        probe.r >= 250 && probe.g >= 250 && probe.b >= 250 && probe.a >= 10 && probe.a <= 16
    ).toBe(false);

    await page.evaluate(() => document.getElementById("palette-probe")?.remove());

    // ARCHITECT: вариант выбора виден только в состоянии choice — кадр колонки снимаем здесь.
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=5`);

    const choiceCard = page
        .getByTestId("stage-card")
        .filter({ hasText: "Which option is correct?" });

    // ARCHITECT: сцена монтируется после ответа мок-сессии — ждём карточку, иначе счёт кнопок пуст.
    await expect(choiceCard).toHaveCount(1);
    await expect(page.locator('[class*="indigo"], [class*="amber"]')).toHaveCount(0);

    const options = choiceCard.locator("button");

    await expect(options.first()).toBeVisible();

    const optionCount = await options.count();

    expect(optionCount).toBeGreaterThan(1);

    for (let index = 0; index < optionCount; index += 1) {
        const option = options.nth(index);
        const color = await borderPixel(option);

        expect(await option.evaluate((node) => node.offsetHeight)).toBeGreaterThanOrEqual(44);
        expect(color).not.toBeNull();
        expect(color.r >= 250 && color.g >= 250 && color.b >= 250).toBe(true);
        expect(color.a >= 10 && color.a <= 16).toBe(true);
    }

    await page.screenshot({ path: `.visual/${testInfo.project.name}-cards.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

test("очередь карточек: одна карточка и переход по «Понятно»", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    // Сначала показан разбор: карточка ровно одна, свёрнутых строк нет.
    const cards = page.getByTestId("stage-card");

    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("go → went");

    // Тихая кнопка «Понятно» закрывает разбор — очередь открывает задание, карточка по-прежнему одна.
    await page.getByTestId("stage-card-understood").click();

    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Yesterday I ___ to the store.");

    await page.screenshot({ path: `.visual/${testInfo.project.name}-queue.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

test("старт не пустой: полоса и реплика репетитора", async ({ page }) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=0`);

    // Полоса-подсказка видна, реплика репетитора не пуста: пустого состояния «Продолжаем урок» нет.
    await expect(page.getByText("сообщений осталось")).toBeVisible();
    await expect(page.getByText("Продолжаем урок")).toHaveCount(0);
    await expect(
        page.getByText(
            "Hi! I am Miya, your tutor. Tell me about your usual morning in two sentences."
        )
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
});

test("композер без подсказок", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=0`);

    const field = page.getByRole("textbox").first();

    await expect(field).toBeVisible();
    // ARCHITECT: плейсхолдер — человеческий, из словаря текущего языка (в мок-режиме это ru).
    await expect(field).toHaveAttribute("placeholder", "Напишите что-нибудь");

    // ARCHITECT: служебных подсказок нет: ни старой подсказки про ответ, ни строки про Enter.
    await expect(page.getByText("Ответьте короткой фразой")).toHaveCount(0);
    await expect(page.getByText(/Enter — отправить/)).toHaveCount(0);

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-composer.png`,
        fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
});

test("шапка без пилюль", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    // ARCHITECT: правило урока — тихая подпись без подложки: фон прозрачный, пилюли нет.
    const rule = page.getByText(/Правило:/);

    await expect(rule).toBeVisible();
    await expect(rule).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

    await page.screenshot({ path: `.visual/${testInfo.project.name}-strip.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

test("drawer истории", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    // Тихая icon-кнопка полосы открывает drawer поверх сцены.
    const historyButton = page.getByTestId("stage-history-button");

    await expect(historyButton).toBeVisible();
    await historyButton.click();

    const dialog = page.getByRole("dialog");

    await expect(dialog).toBeVisible();
    // Список сессий мок-хранилища непустой: строка сессии появляется.
    await expect(page.getByTestId("stage-history-session").first()).toBeVisible();

    // ARCHITECT: реплики идут от новых к старым: первая строка списка — последняя реплика ленты.
    await expect(page.getByTestId("stage-history-message").first()).toContainText(
        "Almost. Look at the verb form and fill the gap."
    );

    await page.screenshot({ path: `.visual/${testInfo.project.name}-history.png`, fullPage: true });

    // Esc закрывает drawer.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    expect(consoleErrors).toEqual([]);
});

test("сцена финала", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    // Финал: карточка итога и действия конца урока стоят в правой колонке.
    const column = page.getByTestId("stage-cards-column");

    await expect(column).toHaveCount(1);
    await expect(page.getByTestId("stage-card")).toHaveCount(1);
    await expect(column.getByTestId("stage-card")).toHaveCount(1);
    await expect(column.getByRole("button", { name: "Новый урок" })).toBeVisible();
    await expect(column.getByTestId("stage-tutor-switch-button")).toBeVisible();

    await page.screenshot({ path: `.visual/${testInfo.project.name}-final.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

test("выбор репетитора", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    const switchButton = page.getByTestId("stage-tutor-switch-button");

    await expect(switchButton).toBeVisible();
    await switchButton.click();

    // Все пять персонажей доступны в одном и том же порядке и с клавиатуры.
    await expect(page.getByRole("radiogroup")).toBeVisible();
    const roster = page.getByRole("radio");
    await expect(roster).toHaveCount(5);
    for (const [i, name] of ["Мия", "Кай", "Найджел", "Нова", "Луна"].entries())
        await expect(roster.nth(i)).toHaveAccessibleName(name);
    await roster.first().click();
    await page.keyboard.press("ArrowLeft");
    await expect(roster.last()).toBeChecked();
    await page.keyboard.press("ArrowRight");
    await expect(roster.first()).toBeChecked();

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-tutor-picker.png`,
        fullPage: true,
    });

    // Esc возвращает фокус на кнопку смены и закрывает диалог.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radiogroup")).toBeHidden();
    await expect(switchButton).toBeFocused();

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: перевод задания скрыт за кнопкой «Перевод»: клик открывает перевод, повторный — прячет (§ ТЗ-18).
test("перевод по кнопке", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    const translate = page.getByRole("button", { name: "Перевод" });
    const translation = page.getByText("Расскажи одним предложением, что ты делал вчера.");

    await expect(translate).toBeVisible();
    // Перевод скрыт, пока ученик его не запросил.
    await expect(translation).toHaveCount(0);
    await expect(translate).toHaveAttribute("aria-expanded", "false");

    // Тач-таргет кнопки не меньше 44 px.
    expect(await translate.evaluate((node) => node.offsetHeight)).toBeGreaterThanOrEqual(44);

    await translate.click();
    await expect(translation).toBeVisible();
    await expect(translate).toHaveAttribute("aria-expanded", "true");

    await translate.click();
    await expect(translation).toHaveCount(0);
    await expect(translate).toHaveAttribute("aria-expanded", "false");

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-translate.png`,
        fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: итоговая карточка — сводка урока: все введённые слова и честные счётчики; блока частых ошибок и
// счётчика ходов в ней больше нет, а продления урока нет вовсе (ТЗ-18, ТЗ-23).
test("сводка урока", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    // Статусов слов больше нет вовсе.
    await expect(page.getByText("не показано")).toHaveCount(0);
    await expect(page.getByText("Частые ошибки")).toHaveCount(0);
    await expect(page.getByText("Новые слова")).toBeVisible();
    // В списке все введённые слова, а счётчик ходов убран.
    await expect(page.getByText("store", { exact: true })).toBeVisible();
    await expect(page.getByText("morning", { exact: true })).toBeVisible();
    await expect(page.getByText("yesterday", { exact: true })).toBeVisible();
    await expect(page.getByText("Введено 3 · употреблено 1")).toBeVisible();

    // Мягкий финал: строки «Продолжим завтра», перехода к словам и отсутствия продления.
    await expect(page.getByText("Урок завершён. Продолжим завтра")).toBeVisible();
    await expect(page.getByRole("link", { name: "К словам" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Закрепить" })).toHaveCount(0);
    const progress = page.getByRole("progressbar");
    const dot = progress.getByTestId("stage-progress-dot");
    const flag = progress.getByTestId("stage-progress-flag");
    await expect(progress).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuenow", "100");
    await expect(dot).toBeVisible();
    await expect(flag).toBeVisible();
    const dotBox = await dot.boundingBox();
    const flagBox = await flag.boundingBox();
    expect(dotBox.x + dotBox.width).toBeLessThan(flagBox.x);

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-final.png`,
        fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: в истории у каждой реплики свой аватар: у репетитора — блобатар, у ученика — профиль или круг (§ ТЗ-18).
test("аватары истории", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=1`);

    await page.getByTestId("stage-history-button").click();
    await expect(page.getByRole("dialog")).toBeVisible();

    const messages = page.getByTestId("stage-history-message");
    const avatars = page.getByTestId("stage-history-avatar");
    const messageCount = await messages.count();

    expect(messageCount).toBeGreaterThan(0);
    expect(await avatars.count()).toBeGreaterThanOrEqual(messageCount);

    await page.screenshot({
        path: `.visual/${testInfo.project.name}-history.png`,
        fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
});

test("чёрная шапка сцены и матовый хром навигации", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=3`);

    const strip = page.getByTestId("stage-strip");

    await expect(strip).toBeVisible();

    // ARCHITECT: правило гейта (aside.fixed) скрывает dev-панель наблюдаемости, но под него попадает и
    // остров сайдбара. Для кадра хрома остров возвращаем: селектор не менее специфичен, объявление позже.
    await page.addStyleTag({
        content: 'aside[data-testid="app-sidebar-island"]{display:flex !important}',
    });

    const island = page.getByTestId("app-sidebar-island");
    const topbar = page.getByTestId("app-mobile-topbar");
    const chrome =
        (await island.count()) > 0
            ? { name: "сайдбар", locator: island }
            : { name: "мобильная шапка", locator: topbar };

    await expect(chrome.locator, `${chrome.name} не виден`).toBeVisible();

    const stripColor = await backgroundColorPixel(strip);
    const chromeColor = await backgroundColorPixel(chrome.locator);

    expect(stripColor).not.toBeNull();
    expect(chromeColor).not.toBeNull();
    expect({ ...stripColor, raw: null }).toEqual({ r: 0, g: 0, b: 0, a: 255, raw: null });
    expect({ ...chromeColor, raw: null }).toEqual({ r: 11, g: 11, b: 13, a: 255, raw: null });
    await expect(strip).toHaveCSS("border-top-width", "0px");
    await expect(strip).toHaveCSS("border-radius", "0px");
    await expect(strip.getByTestId("stage-history-button")).toBeVisible();

    await page.screenshot({ path: `.visual/${testInfo.project.name}-chrome.png`, fullPage: true });

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: верный ответ показывает bloom на карточке задания и держит её до смены очереди (§ ТЗ-20).
// Фикстура ?mockStage=8 приходит уже отвеченной верно, поэтому bloom играет на маунте, а очередь продвигается
// не раньше, чем показ отыграет; промах bloom не даёт вовсе.
test("bloom верного ответа: показ на карточке до смены очереди", async ({ page }, testInfo) => {
    const consoleErrors = collectErrors(page);
    const card = () =>
        page.getByTestId("stage-card").filter({ hasText: "Which sentence is correct?" });

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=8`);

    // Карточка верного задания и bloom на ней видны в окне удержания — очередь ещё не сменилась.
    await expect(card()).toHaveCount(1);

    const bloom = page.getByTestId("correct-bloom");

    await expect(bloom).toHaveCount(1);

    const first = await page.screenshot({
        path: `.visual/${testInfo.project.name}-bloom.png`,
        fullPage: true,
    });

    await page.waitForTimeout(300);

    const second = await page.screenshot({ fullPage: true });

    expect(first.equals(second), "кадры bloom идентичны, хотя показ обязан меняться").toBe(false);

    // Удержание истекло — очередь продвинулась: карточка задания и bloom исчезли. Ждём именно смены,
    // а не мгновенного кадра: длительность удержания 750 ms, поэтому проверка отстаёт на свой срок.
    await expect(card()).toHaveCount(0);
    await expect(bloom).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: промах bloom не даёт: неверный выбор — только сигнал промаха и строка разбора (§ ТЗ-20).
test("bloom верного ответа: промах его не даёт", async ({ page }) => {
    const consoleErrors = collectErrors(page);
    const card = () =>
        page.getByTestId("stage-card").filter({ hasText: "Which option is correct?" });

    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=5`);

    await expect(card()).toHaveCount(1);

    // Неверный вариант bloom не даёт.
    await card()
        .getByRole("button", { name: /I goed to school/ })
        .click();
    await expect(page.getByTestId("correct-bloom")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: при reduced-motion bloom статичен: остаётся один тинт без масштаба и анимации.
test("bloom верного ответа: reduced-motion статичен", async ({ page }) => {
    const consoleErrors = collectErrors(page);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await useMockUser(page);
    await page.goto(`/app/chat/${SESSION_ID}?mockStage=8`);

    const bloom = page.getByTestId("correct-bloom");

    await expect(bloom).toHaveCount(1);

    const tint = bloom.locator(":scope > *").first();

    // Тинт статичен: непрозрачность задана классом, масштаба нет — анимации не запускаются (§7.2).
    expect(await tint.evaluate((node) => window.getComputedStyle(node).opacity)).toBe("0.08");
    expect(await tint.evaluate((node) => window.getComputedStyle(node).transform)).toBe("none");

    expect(consoleErrors).toEqual([]);
});

// ARCHITECT: computed color в Chromium сериализуется как oklab из-за color-mix Tailwind v4; canvas-пиксель
// даёт компоненты независимо от формата сериализации — сравнение хрома форматонезависимо.
async function backgroundColorPixel(locator) {
    return locator.evaluate((node) => {
        const value = getComputedStyle(node).backgroundColor;
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (ctx === null) return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return { r: data[0], g: data[1], b: data[2], a: data[3], raw: value };
    });
}
