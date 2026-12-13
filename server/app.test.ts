// ARCHITECT: тесты приложения не переключают окружение: общий setup-файл (src/test/setup.ts) трогает
// window, а нужные здесь Node-API (http-сервер, fetch) в jsdom доступны, поэтому отдельная настройка
// environment для этого файла не нужна.
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express, NextFunction, Request, Response as ExpressResponse } from "express";
import { afterAll, describe, expect, it, vi } from "vitest";

import { buildApp } from "./app.ts";
import { parseCards, withoutTaskEcho } from "./chat/contract.ts";
import { buildLessonPlan } from "./chat/lessonPlan.ts";
import { buildLessonState } from "./chat/lessonState.ts";
import type { LessonState } from "./chat/lessonState.ts";
import { COOKIE_NAMES } from "./cookies.ts";
import type { SupabaseEnv } from "./supabase.ts";

interface RunningApp {
    readonly server: Server;
    readonly baseUrl: string;
}

interface ErrorEnvelopeBody {
    readonly error: {
        readonly code: string;
        readonly message: string;
        readonly requestId: string;
    };
}

/** Поднимает приложение на случайном порту и возвращает адрес для запросов. */
async function startApp(app: Express = buildApp()): Promise<RunningApp> {
    const server = app.listen(0);
    await new Promise<void>((resolve) => {
        server.once("listening", () => resolve());
    });

    const address: AddressInfo | string | null = server.address();
    if (address === null || typeof address === "string") {
        throw new Error("Тестовый сервер не сообщил TCP-адрес");
    }

    return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

/** Сначала рвём keep-alive соединения fetch, потом ждём close: иначе прогон висит до таймаута. */
async function stopApp(server: Server): Promise<void> {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
    });
}

async function errorBody(response: Response): Promise<ErrorEnvelopeBody> {
    return (await response.json()) as ErrorEnvelopeBody;
}

/** Маршрут, который бросает ошибку с сентинелом: проверяет безопасность конверта и логов. */
function registerThrowingRoute(app: Express): void {
    app.get("/boom", () => {
        throw new Error("sentinel-500");
    });
}

const running = await startApp();

afterAll(async () => {
    await stopApp(running.server);
});

describe("карточки чата", () => {
    it("correctedMessage: строка проходит, null и oversize отбрасываются, лишние поля отклоняются", () => {
        expect(
            parseCards(JSON.stringify({ correctedMessage: "I went home." }))?.correctedMessage
        ).toBe("I went home.");
        // ARCHITECT: поле обязательное строкой (§ ТЗ-22): null больше не допускается, блок карточек отбрасывается.
        expect(parseCards(JSON.stringify({ correctedMessage: null }))).toBeNull();
        // ARCHITECT: граница схемы 2000 символов: длиннее — карточки нет вовсе, ответ не ломается.
        expect(parseCards(JSON.stringify({ correctedMessage: "a".repeat(2001) }))).toBeNull();
        expect(
            parseCards(JSON.stringify({ correctedMessage: "I went.", unexpected: true }))
        ).toBeNull();
        // Битый JSON карточек — тоже «карточек нет», а не исключение.
        expect(parseCards('{"correctedMessage":')).toBeNull();
    });

    it("withoutTaskEcho вырезает эхо карточки и строку Mixed words, а пустой текст не отдаёт", () => {
        const quiz = {
            type: "gap-fill" as const,
            prompt: "Fill in the gap: I ___ home yesterday.",
            answer: "went",
        };
        const echo = "Complete: I ___ home yesterday.";

        expect(withoutTaskEcho(`Good. ${echo}`, quiz)).toBe("Good.");
        expect(withoutTaskEcho("Nice work.\nMixed words: went, home", quiz)).toBe("Nice work.");
        // ARCHITECT: пустой reply недопустим: если вырезать нечего оставить, возвращается исходный текст.
        expect(withoutTaskEcho(echo, quiz)).toBe(echo);
    });
});

describe("buildApp", () => {
    it("отвечает на /api/health фиксированным конвертом и заголовками безопасности", async () => {
        const response = await fetch(`${running.baseUrl}/api/health`);
        const body = (await response.json()) as Record<string, unknown>;

        expect(response.status).toBe(200);
        expect(body).toEqual({ ok: true, service: "blobus-api" });
        expect(Object.keys(body)).toEqual(["ok", "service"]);
        expect(response.headers.get("x-request-id")).toBeTruthy();
        expect(response.headers.get("x-content-type-options")).toBe("nosniff");
        expect(response.headers.get("x-powered-by")).toBeNull();
    });

    it("отдаёт health с типом application/json", async () => {
        const response = await fetch(`${running.baseUrl}/api/health`);

        expect(response.headers.get("content-type")).toContain("application/json");
    });

    it("выдаёт разный requestId на два запроса", async () => {
        const first = await fetch(`${running.baseUrl}/api/health`);
        const second = await fetch(`${running.baseUrl}/api/health`);

        expect(first.headers.get("x-request-id")).not.toBe(second.headers.get("x-request-id"));
    });
});

describe("конверт ошибок", () => {
    it("отвечает 404 безопасным конвертом на неизвестный путь", async () => {
        const response = await fetch(`${running.baseUrl}/api/unknown`);
        const body = await errorBody(response);

        expect(response.status).toBe(404);
        expect(body.error.code).toBe("NOT_FOUND");
        expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
        expect(body.error).not.toHaveProperty("stack");
    });

    it("отклоняет тело больше 16kb кодом PAYLOAD_TOO_LARGE", async () => {
        const response = await fetch(`${running.baseUrl}/api/health`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: "x".repeat(17 * 1024) }),
        });
        const body = await errorBody(response);

        expect(response.status).toBe(413);
        expect(body.error.code).toBe("PAYLOAD_TOO_LARGE");
    });

    it("отвечает BAD_REQUEST на невалидный JSON и не повторяет тело запроса", async () => {
        const response = await fetch(`${running.baseUrl}/api/health`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: '{ "note": "sentinel-pii-123"',
        });
        const text = await response.text();

        expect(response.status).toBe(400);
        expect(text).toContain("BAD_REQUEST");
        expect(text).not.toContain("sentinel-pii-123");
    });

    it("отвечает INTERNAL на брошенный маршрут и не раскрывает сообщение ошибки", async () => {
        const boom = await startApp(buildApp(registerThrowingRoute));

        try {
            const response = await fetch(`${boom.baseUrl}/boom`);
            const text = await response.text();

            expect(response.status).toBe(500);
            expect(text).toContain("INTERNAL");
            expect(text).not.toContain("sentinel-500");
            expect(text).not.toContain("stack");
            expect(response.headers.get("x-request-id")).toBeTruthy();
        } finally {
            await stopApp(boom.server);
        }
    });

    it("не пишет в лог тело запроса и сообщение ошибки", async () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const boom = await startApp(buildApp(registerThrowingRoute));

        try {
            await fetch(`${running.baseUrl}/api/health`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: '{ "note": "sentinel-pii-123"',
            });
            await fetch(`${boom.baseUrl}/boom`);

            const logged = spy.mock.calls
                .flat()
                .map((argument) => String(argument))
                .join("\n");

            expect(logged).toContain("BAD_REQUEST");
            expect(logged).toContain("INTERNAL");
            expect(logged).not.toContain("sentinel-pii-123");
            expect(logged).not.toContain("sentinel-500");
        } finally {
            await stopApp(boom.server);
            spy.mockRestore();
        }
    });
});

// ARCHITECT: роуты чата и сессий поднимаются без локального стека: клиенты БД и проверка токена подменяются
// in-memory реализацией, поэтому негативные проверки идут по настоящему HTTP через транспорт buildApp, а не
// по мокам обработчиков (§16.14). Фейк поддерживает только те цепочки PostgREST, что используют эти роуты:
// select/insert/update/delete, eq/in/gte, order, limit, maybeSingle.
const fake = vi.hoisted(() => {
    type Row = Record<string, unknown>;
    type Filter = { readonly column: string; readonly op: string; readonly value: unknown };
    type Sort = { readonly column: string; readonly ascending: boolean };

    const tables = new Map<string, Row[]>();
    const users = new Map<string, string>();

    const rowsOf = (table: string): Row[] => {
        const existing = tables.get(table);
        if (existing !== undefined) return existing;
        const created: Row[] = [];
        tables.set(table, created);
        return created;
    };

    /** Дефолты, которые в БД ставит схема: без них не работают порядок по времени и чтение по id. */
    const stamp = (table: string, row: Row): Row => {
        if (row.id === undefined) row.id = randomUUID();
        if (table === "lessons" && row.started_at === undefined)
            row.started_at = new Date().toISOString();
        if ((table === "sessions" || table === "messages") && row.created_at === undefined)
            row.created_at = new Date().toISOString();
        if (table === "sessions" && row.updated_at === undefined) row.updated_at = row.created_at;
        return row;
    };

    /** Проекция на выбранные колонки: PostgREST отдаёт только их, а строгая схема лишних ключей не терпит. */
    const project = (row: Row, selected: string): Row => {
        const projected: Row = {};

        for (const part of selected.split(",")) {
            const name = (part.trim().split("!")[0] ?? "").split(".")[0]?.trim() ?? "";

            if (name !== "" && !name.includes("(") && name in row) projected[name] = row[name];
        }

        return projected;
    };

    const from = (table: string) => {
        const filters: Filter[] = [];
        const sorts: Sort[] = [];
        let count: number | null = null;
        let columns: string | null = null;
        let action = "select";
        let values: Row | readonly Row[] = {};

        const matching = (): Row[] =>
            rowsOf(table).filter((row) =>
                filters.every((filter) => {
                    const value = row[filter.column];
                    if (filter.op === "eq") return value === filter.value;
                    if (filter.op === "gte")
                        return String(value ?? "") >= String(filter.value ?? "");
                    return Array.isArray(filter.value) && filter.value.includes(value);
                })
            );

        /** Ответ строками как в PostgREST: выбранные колонки, если select был. */
        const respond = (value: Row[]): Row[] => {
            const selected = columns;

            return selected === null || selected.trim() === ""
                ? value
                : value.map((row) => project(row, selected));
        };

        const run = async (): Promise<Row[]> => {
            if (action === "select") {
                const sorted = [...matching()].sort((left, right) => {
                    for (const sort of sorts) {
                        const a = String(left[sort.column] ?? "");
                        const b = String(right[sort.column] ?? "");
                        if (a !== b) return (a < b ? -1 : 1) * (sort.ascending ? 1 : -1);
                    }
                    return 0;
                });
                return respond(count === null ? sorted : sorted.slice(0, count));
            }

            const rows = rowsOf(table);
            const touched = matching();

            if (action === "delete") {
                for (const row of touched) {
                    const at = rows.indexOf(row);
                    if (at >= 0) rows.splice(at, 1);
                }
                return respond(touched);
            }

            if (action === "update") {
                for (const row of touched) Object.assign(row, values);
                return respond(touched);
            }

            const list = Array.isArray(values) ? values : [values];
            const created = list.map((value) => stamp(table, { ...value }));
            for (const row of created) rows.push(row);
            return respond(created);
        };

        const builder = {
            select: (next?: string) => {
                columns = next ?? "";
                return builder;
            },
            insert: (next: Row | readonly Row[]) => {
                action = "insert";
                values = next;
                return builder;
            },
            update: (next: Row) => {
                action = "update";
                values = next;
                return builder;
            },
            delete: () => {
                action = "delete";
                return builder;
            },
            eq: (column: string, value: unknown) => {
                filters.push({ column, op: "eq", value });
                return builder;
            },
            gte: (column: string, value: unknown) => {
                filters.push({ column, op: "gte", value });
                return builder;
            },
            in: (column: string, value: readonly unknown[]) => {
                filters.push({ column, op: "in", value: [...value] });
                return builder;
            },
            order: (column: string, options?: { readonly ascending?: boolean }) => {
                sorts.push({ column, ascending: options?.ascending !== false });
                return builder;
            },
            limit: (next: number) => {
                count = next;
                return builder;
            },
            maybeSingle: async () => ({ data: (await run())[0] ?? null, error: null }),
            single: async () => ({ data: (await run())[0] ?? null, error: null }),
            then: <TResult>(
                onfulfilled: (value: { readonly data: Row[]; readonly error: null }) => TResult
            ): Promise<TResult> => run().then((data) => onfulfilled({ data, error: null })),
        };

        return builder;
    };

    return {
        users,
        seed: (table: string, row: Row): Row => {
            const created = stamp(table, { ...row });
            rowsOf(table).push(created);
            return created;
        },
        client: {
            from,
            rpc: () => Promise.resolve({ data: null, error: null }),
            auth: { getUser: () => Promise.resolve({ data: { user: null }, error: null }) },
        },
    };
});

// ARCHITECT: сервисный и пользовательский клиенты — один фейк: разницу прав проверяет RLS-набор, а здесь
// важно лишь то, что роут не выходит за пределы своей строки (владение сессией).
vi.mock("./supabase.ts", () => ({
    createServiceClient: () => fake.client,
    createUserClient: () => fake.client,
}));

// ARCHITECT: проверка токена заменяется таблицей «токен → userId»: подпись и Supabase Auth в тесте не нужны,
// а 401 без cookie сессии проверяется настоящим middleware роута.
vi.mock("./auth.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./auth.ts")>()),
    verifyAccessToken: async (_env: unknown, token: string) => {
        const userId = fake.users.get(token);
        if (userId === undefined) throw new Error("INVALID_TOKEN");

        return {
            userId,
            email: null,
            aud: "authenticated",
            exp: Math.floor(Date.now() / 1000) + 600,
            providerAvatarUrl: null,
        };
    },
    // ARCHITECT: личность ставится ДО лимитера, как в настоящем middleware (§16.7): токен берётся из той же
    // таблицы, что у verifyAccessToken, поэтому порядок проверок в тесте совпадает с продом.
    requireVerifiedUser:
        () =>
        (req: Request, res: ExpressResponse, next: NextFunction): void => {
            const cookie = req.headers.cookie ?? "";
            const match = /(?:^|;\s*)blobus_access_token=([^;]+)/.exec(cookie);
            const userId =
                match === null ? undefined : fake.users.get(decodeURIComponent(match[1] ?? ""));

            if (userId === undefined) {
                res.status(401).json({ error: { code: "UNAUTHORIZED" } });

                return;
            }

            res.locals.userId = userId;
            res.locals.accessToken = match?.[1] ?? "";
            next();
        },
}));

const TEST_ENV: SupabaseEnv = {
    SUPABASE_URL: "http://127.0.0.1:54321",
    SUPABASE_PUBLISHABLE_KEY: "test-publishable",
    SUPABASE_SECRET_KEY: "test-secret",
};

/** CSRF-пара: значение куки и заголовка совпадают, формат — 32 символа base64url. */
const CSRF_TOKEN = "c".repeat(32);
const TUTOR_ID = "miya";
const MODE = "speaking";

/** Приложение со смонтированными роутами чата и сессий: без env они не поднимаются вовсе. */
function startApiApp(): Promise<RunningApp> {
    return startApp(buildApp(undefined, TEST_ENV));
}

/** Пользователь с токеном: id и значение cookie access-токена. */
function seedUser(): { readonly id: string; readonly token: string } {
    const id = randomUUID();
    const token = `token-${randomUUID()}`;
    fake.users.set(token, id);

    return { id, token };
}

/** Заголовки мутации: cookie сессии (если есть) плюс CSRF-пара и origin, совпадающий с hostname запроса. */
function apiHeaders(baseUrl: string, token: string | null): Record<string, string> {
    const cookies = [`${COOKIE_NAMES.csrfToken}=${CSRF_TOKEN}`];
    if (token !== null) cookies.unshift(`${COOKIE_NAMES.accessToken}=${token}`);

    return {
        cookie: cookies.join("; "),
        "x-csrf-token": CSRF_TOKEN,
        origin: baseUrl,
        "content-type": "application/json",
    };
}

/** Сессия пользователя в фейковой базе: та же пара (репетитор, режим), что у остальных тестов. */
function seedSession(userId: string): string {
    const id = randomUUID();

    fake.seed("sessions", {
        id,
        user_id: userId,
        title: null,
        tutor_id: TUTOR_ID,
        mode: MODE,
        created_at: "2026-12-01T09:00:00.000Z",
        updated_at: "2026-12-01T09:30:00.000Z",
    });

    return id;
}

/** Урок сессии: строка фейковой базы с документом { plan, state }; состояние задаёт тест. */
function seedLesson(
    sessionId: string,
    overrides: Partial<LessonState> = {}
): Record<string, unknown> {
    const plan = buildLessonPlan({ level: "B1", mode: MODE, locale: "ru" });
    const state = {
        ...buildLessonState({ level: "B1", mode: MODE, locale: "ru", plan, turnsLeft: 2 }),
        ...overrides,
    };

    // ARCHITECT: время начала растёт с каждым уроком: порядок строк истории проверяется без гонки часов.
    lessonClock += 1;

    return fake.seed("lessons", {
        session_id: sessionId,
        daily_minutes: 20,
        started_at: new Date(Date.UTC(2026, 11, 1, 9, 0, lessonClock)).toISOString(),
        plan: { plan, state },
    });
}

/** Счётчик времени начала уроков фейковой базы: монотонно растёт внутри прогона файла. */
let lessonClock = 0;

/** Состояние урока из строки фейковой базы: строка мутируется на месте, поэтому читается после запроса. */
function stateOf(row: Record<string, unknown>): LessonState | null {
    const document = row.plan as { readonly state?: LessonState } | undefined;

    return document?.state ?? null;
}

describe("жизненный цикл урока внутри одного чата", () => {
    it("продление удалено: роут отвечает 404 без cookie сессии", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            const response = await fetch(`${app.baseUrl}/api/chat/lesson/extend`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, null),
                body: JSON.stringify({ sessionId }),
            });

            // Продление удалено из контракта: роута нет, отвечает 404-fallback (§ ТЗ-27).
            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
        } finally {
            await stopApp(app.server);
        }
    });

    it("продление чужой сессии отвечает 404 и состояние не меняется", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const other = seedUser();
            const sessionId = seedSession(other.id);
            const lesson = seedLesson(sessionId, { stage: "S6", wrap_offer: true });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson/extend`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });

            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
            expect(stateOf(lesson)?.wrap_offer).toBe(true);
        } finally {
            await stopApp(app.server);
        }
    });

    it("продление удалено: открытый урок тоже получает 404", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            seedLesson(sessionId, { stage: "S3", wrap_offer: false });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson/extend`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });

            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
        } finally {
            await stopApp(app.server);
        }
    });

    it("продление удалено: закрытый урок тоже получает 404", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            seedLesson(sessionId, { stage: "S6", closed: true, wrap_offer: false });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson/extend`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });

            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
        } finally {
            await stopApp(app.server);
        }
    });

    it("продление удалено: офер закрепления больше не снимается", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            const lesson = seedLesson(sessionId, { stage: "S6", closed: false, wrap_offer: true });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson/extend`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });
            const state = stateOf(lesson);

            // Роута нет: состояние урока не меняется, офер остаётся как записан.
            expect(response.status).toBe(404);
            expect(state?.wrap_offer).toBe(true);
            expect(state?.closed).toBe(false);
            expect(state?.stage).toBe("S6");
        } finally {
            await stopApp(app.server);
        }
    });

    it("новый урок при идущем уроке отвечает 409 LESSON_OPEN", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            seedLesson(sessionId, { stage: "S3", closed: false, wrap_offer: false });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });

            expect(response.status).toBe(409);
            expect((await errorBody(response)).error.code).toBe("LESSON_OPEN");
        } finally {
            await stopApp(app.server);
        }
    });

    it("новый урок в чужой сессии отвечает 404", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const other = seedUser();
            const sessionId = seedSession(other.id);
            seedLesson(sessionId, { stage: "S6", closed: true });
            const response = await fetch(`${app.baseUrl}/api/chat/lesson`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ sessionId }),
            });

            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
        } finally {
            await stopApp(app.server);
        }
    });

    it("создание сессии с той же парой возвращает ту же сессию, а не дубликат", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            seedLesson(sessionId, { stage: "S3", closed: false, wrap_offer: false });

            const first = await fetch(`${app.baseUrl}/api/sessions`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ tutorId: TUTOR_ID, mode: MODE }),
            });
            const firstBody = (await first.json()) as { readonly session: { readonly id: string } };
            const second = await fetch(`${app.baseUrl}/api/sessions`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ tutorId: TUTOR_ID, mode: MODE }),
            });
            const secondBody = (await second.json()) as {
                readonly session: { readonly id: string };
            };

            expect(first.status).toBe(200);
            expect(second.status).toBe(200);
            expect(firstBody.session.id).toBe(sessionId);
            expect(secondBody.session.id).toBe(sessionId);
        } finally {
            await stopApp(app.server);
        }
    });

    it("создание сессии не отдаёт чужую сессию с той же парой", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const other = seedUser();
            const mine = seedSession(me.id);
            seedSession(other.id);

            const response = await fetch(`${app.baseUrl}/api/sessions`, {
                method: "POST",
                headers: apiHeaders(app.baseUrl, me.token),
                body: JSON.stringify({ tutorId: TUTOR_ID, mode: MODE }),
            });
            const body = (await response.json()) as { readonly session: { readonly id: string } };

            expect(response.status).toBe(200);
            expect(body.session.id).toBe(mine);
        } finally {
            await stopApp(app.server);
        }
    });

    it("история чужой сессии отвечает 404", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const other = seedUser();
            const sessionId = seedSession(other.id);
            seedLesson(sessionId);
            const response = await fetch(`${app.baseUrl}/api/chat/history?sessionId=${sessionId}`, {
                headers: { cookie: `${COOKIE_NAMES.accessToken}=${me.token}` },
            });

            expect(response.status).toBe(404);
            expect((await errorBody(response)).error.code).toBe("NOT_FOUND");
        } finally {
            await stopApp(app.server);
        }
    });

    it("история отдаёт уроки только своей сессии и по возрастанию времени", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const other = seedUser();
            const sessionId = seedSession(me.id);
            const first = String(seedLesson(sessionId, { stage: "S6", closed: true }).id);
            const second = String(seedLesson(sessionId, { stage: "S3" }).id);
            const foreign = seedSession(other.id);

            seedLesson(foreign, { stage: "S6", closed: true });

            const response = await fetch(`${app.baseUrl}/api/chat/history?sessionId=${sessionId}`, {
                headers: { cookie: `${COOKIE_NAMES.accessToken}=${me.token}` },
            });
            const body = (await response.json()) as {
                readonly lessons: readonly {
                    readonly id: string;
                    readonly startedAt: string;
                    readonly closed: boolean;
                }[];
            };
            const times = body.lessons.map((lesson) => lesson.startedAt);

            expect(response.status).toBe(200);
            expect(body.lessons.map((lesson) => lesson.id)).toEqual([first, second]);
            expect(body.lessons[0]?.closed).toBe(true);
            expect(body.lessons[1]?.closed).toBe(false);
            expect([...times].sort()).toEqual(times);
        } finally {
            await stopApp(app.server);
        }
    });

    it("история отдаёт офер закрепления и сохраняет порядок уроков по возрастанию", async () => {
        const app = await startApiApp();

        try {
            const me = seedUser();
            const sessionId = seedSession(me.id);
            const first = String(seedLesson(sessionId, { stage: "S3" }).id);
            const second = String(
                seedLesson(sessionId, { stage: "S6", closed: false, wrap_offer: true }).id
            );

            const response = await fetch(`${app.baseUrl}/api/chat/history?sessionId=${sessionId}`, {
                headers: { cookie: `${COOKIE_NAMES.accessToken}=${me.token}` },
            });
            const body = (await response.json()) as {
                readonly lessons: readonly {
                    readonly id: string;
                    readonly startedAt: string;
                    readonly wrapOffer: boolean;
                }[];
            };
            const times = body.lessons.map((lesson) => lesson.startedAt);

            expect(response.status).toBe(200);
            expect(body.lessons.map((lesson) => lesson.id)).toEqual([first, second]);
            // ARCHITECT: офер — состояние урока: у открытого урока без офера false, у WRAP-урока true.
            expect(body.lessons[0]?.wrapOffer).toBe(false);
            expect(body.lessons[1]?.wrapOffer).toBe(true);
            expect([...times].sort()).toEqual(times);
        } finally {
            await stopApp(app.server);
        }
    });
});
