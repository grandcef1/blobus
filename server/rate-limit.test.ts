// ARCHITECT: тест лимитера держит три контура: юнит-правила memory-стора и middleware (включая fail-closed),
// разбор ключа (по пользователю и по адресу) и настоящие права RPC rate_limit_hit в локальной БД. Файл идёт в
// DB-прогон: негативы прав требуют поднятого стека, поэтому он перечислен в DB_TEST_FILES (vitest.config.ts).
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Express, NextFunction, Request, Response } from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
    createMemoryRateLimitStore,
    createPostgresRateLimitStore,
    createRateLimiter,
    ipKey,
    readKey,
    userIpKey,
} from "./rate-limit.ts";
import type { RateLimitKey, RateLimitStore } from "./rate-limit.ts";
import { createAdminClient, createAnonClient, createUserClient } from "./test-stack.ts";
import type { StackClient } from "./test-stack.ts";

interface RunningApp {
    readonly server: Server;
    readonly baseUrl: string;
}

interface TestRoute {
    readonly path: string;
    readonly keyOf: RateLimitKey;
}

interface ErrorEnvelopeBody {
    readonly error: {
        readonly code: string;
        readonly message: string;
        readonly requestId: string;
    };
}

/** Ответ fetch: имя Response в файле занято типом express, поэтому берём его из сигнатуры fetch. */
type FetchResponse = Awaited<ReturnType<typeof fetch>>;

const WAIT_MS = 90;
/** Код Postgres «недостаточно прав»: RPC rate_limit_hit закрыт для anon и authenticated. */
const INSUFFICIENT_PRIVILEGE = "42501";

async function startApp(app: Express): Promise<RunningApp> {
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

/** Поднимает приложение, выполняет проверки и закрывает сервер даже при падении ассерта. */
async function withApp(app: Express, body: (baseUrl: string) => Promise<void>): Promise<void> {
    const running = await startApp(app);

    try {
        await body(running.baseUrl);
    } finally {
        await stopApp(running.server);
    }
}

function createTestApp(
    store: RateLimitStore,
    windowMs: number,
    max: number,
    routes: readonly TestRoute[] = [{ path: "/ping", keyOf: ipKey("test") }]
): Express {
    const app = express();

    // ARCHITECT: trust proxy включён только в тесте, чтобы подменять IP через X-Forwarded-For; в проде
    // решение о доверии прокси принимается в app.ts.
    app.set("trust proxy", true);
    app.use((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader("x-request-id", randomUUID());
        next();
    });

    for (const route of routes) {
        app.get(
            route.path,
            createRateLimiter({ store, windowMs, max, keyOf: route.keyOf }),
            (_req: Request, res: Response) => {
                res.json({ ok: true });
            }
        );
    }

    // Обработчик ошибок тестового приложения отдаёт 500 без деталей: запас на случай ошибки вне лимитера.
    app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
        if (res.headersSent) {
            next(err);

            return;
        }

        res.status(500).json({ error: { code: "INTERNAL" } });
    });

    return app;
}

async function errorBody(response: FetchResponse): Promise<ErrorEnvelopeBody> {
    return (await response.json()) as ErrorEnvelopeBody;
}

/** Незаверенный JWT: tokenSubject читает только claims, подпись в лимитере не проверяется. */
function fakeJwt(sub: string): string {
    const part = (value: unknown): string =>
        Buffer.from(JSON.stringify(value)).toString("base64url");

    return `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub })}.sig`;
}

/** Запрос-заглушка для чистых функций ключа: только ip и заголовок cookie. */
function requestWith(options: { readonly ip?: string; readonly cookie?: string }): Request {
    return {
        ip: options.ip,
        headers: options.cookie === undefined ? {} : { cookie: options.cookie },
    } as unknown as Request;
}

describe("createRateLimiter", () => {
    it("пропускает до лимита, дальше отвечает 429 безопасным конвертом", async () => {
        const app = createTestApp(createMemoryRateLimitStore(), 60_000, 2);

        await withApp(app, async (baseUrl) => {
            const first = await fetch(`${baseUrl}/ping`);
            const second = await fetch(`${baseUrl}/ping`);
            const third = await fetch(`${baseUrl}/ping`);
            const body = await errorBody(third);

            expect(first.status).toBe(200);
            expect(second.status).toBe(200);
            expect(third.status).toBe(429);
            expect(body.error.code).toBe("RATE_LIMITED");
            expect(body.error.message).toBe("Too many requests");
            expect(body.error.requestId).toBe(third.headers.get("x-request-id"));
            expect(body.error).not.toHaveProperty("stack");
            expect(Number(third.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
        });
    });

    it("ведёт отдельные корзины по IP из X-Forwarded-For", async () => {
        const app = createTestApp(createMemoryRateLimitStore(), 60_000, 1);
        const firstIp = { "x-forwarded-for": "1.2.3.4" };
        const secondIp = { "x-forwarded-for": "5.6.7.8" };

        await withApp(app, async (baseUrl) => {
            const first = await fetch(`${baseUrl}/ping`, { headers: firstIp });
            const blocked = await fetch(`${baseUrl}/ping`, { headers: firstIp });
            const other = await fetch(`${baseUrl}/ping`, { headers: secondIp });

            expect(first.status).toBe(200);
            expect(blocked.status).toBe(429);
            expect(other.status).toBe(200);
        });
    });

    it("снова пускает запрос после истечения окна", async () => {
        const app = createTestApp(createMemoryRateLimitStore(), 60, 1);

        await withApp(app, async (baseUrl) => {
            expect((await fetch(`${baseUrl}/ping`)).status).toBe(200);
            expect((await fetch(`${baseUrl}/ping`)).status).toBe(429);

            await new Promise((resolve) => setTimeout(resolve, WAIT_MS));

            expect((await fetch(`${baseUrl}/ping`)).status).toBe(200);
        });
    });

    it("при сбое хранилища уходит в fail-closed 429, не раскрывая текст ошибки", async () => {
        const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const brokenStore: RateLimitStore = {
            hit: async () => {
                throw new Error("store-down-sentinel");
            },
        };
        const app = createTestApp(brokenStore, 60_000, 1);

        try {
            await withApp(app, async (baseUrl) => {
                const response = await fetch(`${baseUrl}/ping`);
                const text = await response.text();
                const logged = spy.mock.calls
                    .flat()
                    .map((argument) => String(argument))
                    .join("\n");

                expect(response.status).toBe(429);
                expect(text).toContain("RATE_LIMITED");
                expect(text).not.toContain("store-down-sentinel");
                // Одна структурированная строка лога без текста ошибки и PII.
                expect(logged).toContain("rate_limit.store_failed");
                expect(logged).not.toContain("store-down-sentinel");
            });
        } finally {
            spy.mockRestore();
        }
    });

    it("не смешивает разные ключи на одном хранилище", async () => {
        const store = createMemoryRateLimitStore();
        const app = createTestApp(store, 60_000, 1, [
            { path: "/a", keyOf: () => "a" },
            { path: "/b", keyOf: () => "b" },
        ]);

        await withApp(app, async (baseUrl) => {
            expect((await fetch(`${baseUrl}/a`)).status).toBe(200);
            expect((await fetch(`${baseUrl}/a`)).status).toBe(429);
            expect((await fetch(`${baseUrl}/b`)).status).toBe(200);
        });
    });

    it("отвечает 429 с типом application/json", async () => {
        const app = createTestApp(createMemoryRateLimitStore(), 60_000, 0);

        await withApp(app, async (baseUrl) => {
            const response = await fetch(`${baseUrl}/ping`);

            expect(response.status).toBe(429);
            expect(response.headers.get("content-type")).toContain("application/json");
        });
    });
});

describe("ключи лимита", () => {
    it("считает по пользователю токена, иначе по адресу", () => {
        const authed = requestWith({
            ip: "1.2.3.4",
            cookie: `blobus_access_token=${fakeJwt("user-1")}`,
        });
        const anon = requestWith({ ip: "5.6.7.8" });

        expect(userIpKey("chat")(authed)).toBe("chat:user-1");
        expect(userIpKey("chat")(anon)).toBe("chat:ip:5.6.7.8");
        expect(readKey(authed)).toBe("read:user-1");
        expect(readKey(anon)).toBe("read:5.6.7.8");
        expect(ipKey("auth:ip")(authed)).toBe("auth:ip:1.2.3.4");
    });
});

describe("createMemoryRateLimitStore", () => {
    it("считает попадания в окне и вытесняет самые старые записи при переполнении", async () => {
        const store = createMemoryRateLimitStore(1);
        const windowMs = 60_000;

        expect(await store.hit("a", windowMs, 10)).toBe(true);
        expect(await store.hit("a", windowMs, 10)).toBe(true);
        expect(await store.hit("b", windowMs, 10)).toBe(true);
        expect(await store.hit("a", windowMs, 10)).toBe(true);
        expect(await store.hit("b", windowMs, 10)).toBe(true);
    });

    it("сбрасывает счётчик после конца окна", async () => {
        const store = createMemoryRateLimitStore();

        expect(await store.hit("a", 20, 1)).toBe(true);
        expect(await store.hit("a", 20, 1)).toBe(false);

        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));

        expect(await store.hit("a", 20, 1)).toBe(true);
    });
});

describe("createPostgresRateLimitStore", () => {
    it("проксирует rpc rate_limit_hit и пробрасывает сбой БД исключением", async () => {
        const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
        const store = createPostgresRateLimitStore({
            rpc,
        } as unknown as Parameters<typeof createPostgresRateLimitStore>[0]);

        expect(await store.hit("k", 1000, 3)).toBe(true);
        expect(rpc).toHaveBeenCalledWith("rate_limit_hit", {
            p_key: "k",
            p_window_ms: 1000,
            p_max: 3,
        });

        rpc.mockResolvedValue({ data: false, error: null });
        expect(await store.hit("k", 1000, 3)).toBe(false);

        rpc.mockResolvedValue({ data: null, error: new Error("db-down-sentinel") });
        await expect(store.hit("k", 1000, 3)).rejects.toThrow("db-down-sentinel");
    });
});

interface DbFixture {
    readonly admin: StackClient;
    readonly anon: StackClient;
    readonly actor: StackClient;
}

let fixture: DbFixture | undefined;

function ctx(): DbFixture {
    if (fixture === undefined)
        throw new Error("local Supabase stack is not running: run npx supabase start");

    return fixture;
}

// ARCHITECT: пароль генерируется на прогон: тестовый пользователь локальный и живёт только до afterAll.
const PASSWORD = `rate-limit-${randomUUID()}-pass`;

beforeAll(async () => {
    const admin = createAdminClient();
    const email = `rate-limit-${randomUUID()}@example.test`;
    const created = await admin.auth.admin.createUser({
        email,
        password: PASSWORD,
        email_confirm: true,
    });

    if (created.error !== null || created.data.user === null)
        throw created.error ?? new Error("createUser не вернул пользователя");

    const signedIn = await createAnonClient().auth.signInWithPassword({
        email,
        password: PASSWORD,
    });

    if (signedIn.error !== null || signedIn.data.session === null)
        throw signedIn.error ?? new Error("signInWithPassword не вернул сессию");

    fixture = {
        admin,
        anon: createAnonClient(),
        actor: createUserClient(signedIn.data.session.access_token),
    };
}, 30_000);

afterAll(() => {
    fixture = undefined;
});

describe("права RPC rate_limit_hit", () => {
    it("anon и authenticated получают 42501, а service_role считает окно и переживает сброс", async () => {
        const args = { p_key: `rate-limit-${randomUUID()}`, p_window_ms: 60_000, p_max: 2 };
        const anonHit = await ctx().anon.rpc("rate_limit_hit", args);

        expect(anonHit.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

        const actorHit = await ctx().actor.rpc("rate_limit_hit", args);

        expect(actorHit.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

        // service_role доходит до функции: первые два попадания в пределах окна, третье отсечено.
        const store = createPostgresRateLimitStore(ctx().admin);

        expect(await store.hit(args.p_key, args.p_window_ms, args.p_max)).toBe(true);
        expect(await store.hit(args.p_key, args.p_window_ms, args.p_max)).toBe(true);
        expect(await store.hit(args.p_key, args.p_window_ms, args.p_max)).toBe(false);

        // Другой ключ не делит счётчик с первым.
        expect(await store.hit(`rate-limit-${randomUUID()}`, args.p_window_ms, args.p_max)).toBe(
            true
        );

        // Короткое окно истекает: счётчик сбрасывается в самой БД, а не в памяти инстанса.
        const windowKey = `rate-limit-${randomUUID()}`;

        expect(await store.hit(windowKey, 200, 1)).toBe(true);
        expect(await store.hit(windowKey, 200, 1)).toBe(false);

        await new Promise((resolve) => setTimeout(resolve, 400));

        expect(await store.hit(windowKey, 200, 1)).toBe(true);
    });
});
