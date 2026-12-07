// ARCHITECT: визуальная проверка сцены урока: четыре состояния мок-режима (?mockStage=0..3) на desktop и
// mobile. Гейт падает, если состояние не отрисовалось, на 360 есть горизонтальный скролл или в консоли
// браузера есть ошибки. Скриншоты складываются в .visual/ (каталог в .gitignore).

import { mkdirSync } from "node:fs";

import { expect, test } from "@playwright/test";

const SESSION_ID = "8f1c2e5a-1c3b-4d2e-9a7f-2b6c4d8e0a11";

const STATES = [
    { index: 0, name: "start", cards: 0 },
    { index: 1, name: "correction-quiz", cards: 2 },
    { index: 2, name: "word", cards: 1 },
    { index: 3, name: "wrap", cards: 1 },
];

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

        // Репетитор присутствует (role=img с именем репетитора), реплика видна всегда.
        await expect(page.getByRole("img").first()).toBeVisible();
        await expect(page.getByTestId("stage-card")).toHaveCount(state.cards);

        // Горизонтального скролла быть не должно ни на 1280, ни на 360.
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );

        expect(overflow).toBeLessThanOrEqual(1);

        await page.screenshot({
            path: `.visual/${testInfo.project.name}-${state.name}.png`,
            fullPage: true,
        });

        expect(consoleErrors).toEqual([]);
    });
}
