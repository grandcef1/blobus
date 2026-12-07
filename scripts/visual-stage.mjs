// ARCHITECT: визуальная проверка сцены урока: восемь состояний мок-режима (?mockStage=0..7) на desktop и
// mobile, по два кадра с интервалом 500 ms. Гейт падает, если состояние не отрисовалось, на 360 есть
// горизонтальный скролл, кольца не видны в thinking, кадры идентичны там, где движение обязательно, или в
// консоли браузера есть ошибки. Скриншоты складываются в .visual/ (каталог в .gitignore).

import { mkdirSync } from "node:fs";

import { expect, test } from "@playwright/test";

const SESSION_ID = "8f1c2e5a-1c3b-4d2e-9a7f-2b6c4d8e0a11";

// ARCHITECT: индекс -> состояние персонажа (см. MOCK_STAGE_TURNS в src/hooks/useChat.ts).
const STATES = [
    { index: 0, name: "listening", rings: 2, cards: 0 },
    { index: 1, name: "correcting", rings: 0, cards: 2 },
    { index: 2, name: "listening-word", rings: 2, cards: 1 },
    { index: 3, name: "idle", rings: 0, cards: 1 },
    { index: 4, name: "praised", rings: 0, cards: 0 },
    { index: 5, name: "concerned", rings: 0, cards: 0 },
    { index: 6, name: "paused", rings: 0, cards: 0 },
    { index: 7, name: "thinking", rings: 3, cards: 0 },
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

for (const state of STATES) {
    test(`сцена: ${state.name}`, async ({ page }, testInfo) => {
        const consoleErrors = [];

        page.on("console", (message) => {
            if (message.type() === "error") consoleErrors.push(message.text());
        });
        page.on("pageerror", (error) => consoleErrors.push(String(error)));

        await page.addInitScript(() => {
            // ARCHITECT: /app/* стоит за ProtectedRoute, поэтому мок-пользователь кладётся в persist auth-store
            // до первого кадра: иначе проверка уводит на форму входа и сцену снимать нечем.
            window.localStorage.setItem(
                "blobus-auth",
                JSON.stringify({
                    state: { user: { id: "u1", email: "u1@example.test" } },
                    version: 0,
                })
            );
        });

        await page.goto(`/app/chat/${SESSION_ID}?mockStage=${state.index}`);

        // Репетитор присутствует (role=img с именем репетитора), карточки колонки — по состоянию сцены.
        await expect(page.getByRole("img").first()).toBeVisible();
        await expect(page.getByTestId("stage-card")).toHaveCount(state.cards);

        // Горизонтального скролла быть не должно ни на 1280, ни на 360.
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );

        expect(overflow).toBeLessThanOrEqual(1);

        const rings = page.locator('[data-testid="presence-ring"]');

        await expect(rings).toHaveCount(state.rings);

        // Кольца обязаны быть отчётливо видны в thinking: три кольца с ненулевой прозрачностью.
        if (state.rings > 0) {
            await page.waitForTimeout(300);

            const opacity = await rings
                .first()
                .evaluate((node) => Number(window.getComputedStyle(node).opacity));

            expect(opacity, `кольца в ${state.name} не видны`).toBeGreaterThan(0.05);
        }

        if (state.name === "thinking") {
            await expect(page.locator('[data-testid="waiting-dot"]')).toHaveCount(3);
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
