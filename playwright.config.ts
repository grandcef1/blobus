// ARCHITECT: конфиг визуальной проверки сцены урока. Это отдельный обязательный гейт (npm run visual:stage),
// браузер ставится командой npx playwright install chromium; в прод-бандл ничего из этого не попадает.
// ARCHITECT: dev-сервер поднимает сам Playwright (переиспользуя уже запущенный) в мок-режиме: VITE_USE_MOCKS.

import { defineConfig } from "@playwright/test";

const baseURL = process.env.VISUAL_BASE_URL ?? "http://localhost:5173";

export default defineConfig({
    testDir: "./scripts",
    testMatch: "visual-stage.mjs",
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 30_000,
    reporter: [["list"]],
    outputDir: ".visual/test-results",
    use: {
        baseURL,
        headless: true,
    },
    projects: [
        { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
        { name: "mobile", use: { viewport: { width: 360, height: 740 } } },
    ],
    webServer: {
        command: "npx vite --port 5173 --strictPort",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 60_000,
        env: { VITE_USE_MOCKS: "true" },
    },
});
