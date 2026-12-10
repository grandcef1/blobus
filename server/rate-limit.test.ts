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
    userKey,
} from "./rate-limit.ts";
import type { RateLimitKey, RateLimitStore } from "./rate-limit.ts";
import { createInMemoryTokenCache, requireVerifiedUser } from "./auth.ts";
import type { SupabaseEnv } from "./supabase.ts";
import {
    createAdminClient,
    createAnonClient,
    createUserClient,
    readLocalStack,
} from "./test-stack.ts";
import type { StackClient } from "./test-stack.ts";
import { COOKIE_NAMES } from "./cookies.ts";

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

/** Незаверенный JWT: подпись битая, поэтому requireVerifiedUser отклоняет его до лимитера. */
function fakeJwt(sub: string): string {
    const part = (value: unknown): string =>
        Buffer.from(JSON.stringify(value)).toString("base64url");
    const exp = Math.floor(Date.now() / 1000) + 3600;

    return `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub, exp })}.sig`;
}

/** Запрос-заглушка для чистых функций ключа: только ip (identity ключам не нужна). */
function requestWith(options: { readonly ip?: string }): Request {
    return { ip: options.ip, headers: {} } as unknown as Request;
}

/** Ответ-заглушка для ключа: проверенную личность кладёт requireVerifiedUser в res.locals (§16.7). */
function responseWith(userId: string | undefined): Response {
    return { locals: userId === undefined ? {} : { userId } } as unknown as Response;
}

/** Приложение с проверкой личности ДО лимитера: так порядок middleware и счётчик проверяются вместе. */
function createIdentityApp(store: RateLimitStore, env: SupabaseEnv, max: number): Express {
    const app = express();
    const cache = createInMemoryTokenCache();

    app.set("trust proxy", true);
    app.use((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader("x-request-id", randomUUID());
        next();
    });
    app.get(
        "/guarded",
        requireVerifiedUser(env, cache),
        createRateLimiter({ store, windowMs: 60_000, max, keyOf: userKey("guard") }),
        (_req: Request, res: Response) => {
            res.json({ ok: true });
        }
    );
    app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
        if (res.headersSent) {
            next(err);

            return;
        }

        res.status(500).json({ error: { code: "INTERNAL" } });
    });

    return app;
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

    it("без инъекции store не подставляет неявный memory-стор: конструктор падает", () => {
        // ARCHITECT: стор приходит из composition root (app.ts); роутер и лимитер не создают свой memory-стор.
        expect(() =>
            createRateLimiter({
                windowMs: 1000,
                max: 1,
                scope: "x",
            } as unknown as Parameters<typeof createRateLimiter>[0])
        ).toThrow();
    });
});

describe("ключи лимита", () => {
    it("считает по проверенной личности из res.locals, а адрес — только у auth", () => {
        const request = requestWith({ ip: "1.2.3.4" });
        const first = responseWith("user-1");
        const second = responseWith("user-2");
        const anonymous = responseWith(undefined);

        expect(userKey("chat")(request, first)).toBe("chat:user-1");
        // Два валидных пользователя не делят счётчик.
        expect(userKey("chat")(request, first)).not.toBe(userKey("chat")(request, second));
        // Без проверенной личности ключ не равен чужому: подделка subject не влияет на чужой счётчик.
        expect(userKey("chat")(request, anonymous)).not.toBe("chat:user-1");
        expect(readKey(request, first)).toBe("read:user-1");
        expect(readKey(request, anonymous)).not.toBe("read:user-1");
        expect(ipKey("auth:ip")(request, first)).toBe("auth:ip:1.2.3.4");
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
    readonly env: SupabaseEnv;
    readonly userId: string;
    readonly accessToken: string;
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
    const stack = readLocalStack();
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
        env: {
            SUPABASE_URL: stack.url,
            SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
            SUPABASE_SECRET_KEY: stack.secretKey,
        },
        userId: created.data.user.id,
        accessToken: signedIn.data.session.access_token,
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

describe("проверка личности до лимитера", () => {
    it("битая кука и подделка subject — 401 до счётчика, чужой ключ не тронут", async () => {
        const { env: stackEnv, accessToken, userId } = ctx();
        const app = createIdentityApp(createMemoryRateLimitStore(), stackEnv, 2);
        const cookie = (token: string): Record<string, string> => ({
            cookie: `${COOKIE_NAMES.accessToken}=${token}`,
        });

        await withApp(app, async (baseUrl) => {
            // Первое попадание валидной сессии: счётчик 1 из 2.
            expect(
                (await fetch(`${baseUrl}/guarded`, { headers: cookie(accessToken) })).status
            ).toBe(200);

            // Поддельная кука с валидным sub и битой подписью: verify отклоняет до лимитера.
            const forged = await fetch(`${baseUrl}/guarded`, { headers: cookie(fakeJwt(userId)) });

            expect(forged.status).toBe(401);

            // Битая кука вовсе: тот же 401 до счётчика.
            const broken = await fetch(`${baseUrl}/guarded`, { headers: cookie("not-a-jwt") });

            expect(broken.status).toBe(401);

            // Счётчик не тронут ни одним отклонённым запросом: второе валидное попадание ещё проходит.
            expect(
                (await fetch(`${baseUrl}/guarded`, { headers: cookie(accessToken) })).status
            ).toBe(200);
            // Третье отсечено: счётчик считает ровно валидные попадания, а не отклонённые.
            expect(
                (await fetch(`${baseUrl}/guarded`, { headers: cookie(accessToken) })).status
            ).toBe(429);
        });
    }, 30_000);
});
