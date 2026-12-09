// ARCHITECT: конфиг тестов отделён от vite.config.ts: прод-сборка не должна знать про vitest, а
// test-поля в прод-конфиге читались бы как её часть. Плагин react нужен и здесь — тесты содержат JSX,
// и компилирует его тот же плагин, что и приложение.
// ARCHITECT: globals: false — describe/it/expect импортируются явно: тест остаётся обычным модулем, а
// его падение не зависит от настроек линтера.

import react from "@vitejs/plugin-react";
import path from "path";
import { configDefaults, defineConfig } from "vitest/config";

// ARCHITECT: файлы, которым нужен поднятый локальный стек Supabase (адрес и ключи читаются из
// `supabase status` в ./server/test-stack.ts). Список ведётся руками: без стека их beforeAll падает,
// поэтому из дефолтного прогона они исключены и запускаются отдельно через `npm run test:db`.
const DB_TEST_FILES = [
    "server/auth.test.ts",
    "server/clients.test.ts",
    "server/profile-avatar.test.ts",
    "server/quota.test.ts",
    "server/rate-limit.test.ts",
    "server/rls-support.test.ts",
    "server/rls.test.ts",
    "server/supabase.test.ts",
    "server/routes/auth.test.ts",
    "server/routes/chat.test.ts",
    "server/routes/placement.test.ts",
    "server/routes/profile.test.ts",
    "server/routes/progress.test.ts",
    "server/routes/sessions.test.ts",
    "server/routes/settings.test.ts",
    "server/routes/tts.test.ts",
    "server/routes/tutors.test.ts",
    "server/routes/vocabulary.test.ts",
];

export default defineConfig(({ mode }) => {
    // ARCHITECT: режим db — портируемый переключатель на DB-прогон (в отличие от env-строки в npm-скрипте,
    // непригодной в cmd.exe): без новых зависимостей. env-флаг RUN_DB_TESTS оставлен для прямых вызовов.
    const runDbTests = mode === "db" || process.env.RUN_DB_TESTS === "true";

    return {
        plugins: [react()],
        resolve: {
            // Тот же алиас, что в vite.config.ts: импорты в тестах пишутся как в коде приложения.
            // ARCHITECT: import.meta.dirname вместо __dirname — конфиг исполняется как ESM.
            alias: {
                "@": path.resolve(import.meta.dirname, "./src"),
            },
        },
        test: {
            environment: "jsdom",
            globals: false,
            setupFiles: ["./src/test/setup.ts"],
            // ARCHITECT: фронтенд-переменные зафиксированы заглушками: юнит-тесты детерминированы и не
            // зависят от локального .env. Значения совпадают с дефолтами кода (src/lib/env.ts, src/lib/seo.ts).
            env: {
                VITE_USE_MOCKS: "true",
                VITE_SITE_URL: "https://blobus-ai.vercel.app",
                VITE_ERROR_LOG_ENDPOINT: "",
                VITE_SENTRY_DSN: "",
            },
            // ARCHITECT: в DB-прогоне включается только список DB-тестов; в дефолтном они исключены.
            // scripts/ покрывается дефолтным паттерном include, отдельная запись не нужна.
            exclude: runDbTests
                ? [...configDefaults.exclude]
                : [...configDefaults.exclude, ...DB_TEST_FILES],
            ...(runDbTests ? { include: DB_TEST_FILES } : {}),
        },
    };
});
