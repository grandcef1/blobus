import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const stationPreview =
    process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/phase-17b";
export default defineConfig({
    plugins: [react(), tailwindcss()],
    define: {
        ...(stationPreview
            ? {
                  "import.meta.env.VITE_USE_MOCKS": JSON.stringify("true"),
                  "import.meta.env.VITE_AUTH_MODE": JSON.stringify("mock"),
                  "import.meta.env.VITE_SENTRY_DSN": JSON.stringify(""),
              }
            : {}),
        __STAGE_PREVIEW__: JSON.stringify(
            stationPreview || (!process.env.VERCEL_ENV && process.env.NODE_ENV !== "production")
        ),
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./src"),
        },
    },
    // ARCHITECT: прокси только для dev-браузера (5173 → 8787): в проде запросы идут на тот же origin.
    // changeOrigin: false сохраняет Host: localhost, поэтому hostname из Origin и req.hostname совпадают и
    // CSRF-проверка (server/csrf.ts) проходит; куки в dev ставятся без Secure и живут на localhost.
    server: {
        proxy: {
            "/api": {
                target: "http://127.0.0.1:8787",
                changeOrigin: false,
            },
        },
    },
});
