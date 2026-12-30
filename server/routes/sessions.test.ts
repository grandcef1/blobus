// ARCHITECT: доменный роутер чтения сессий проверяется по реальному HTTP на локальном стеке Supabase:
// каждый тест поднимает своё приложение (лимиты в памяти экземпляра не перетекают в соседние проверки) и
// свой аккаунт. Негативные проверки обязательны: аноним, подделка, IDOR, лимит, пустой список, прямой RLS.
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../app.ts";
import { COOKIE_NAMES, configureCookies } from "../cookies.ts";
import type { SupabaseEnv } from "../supabase.ts";
import {
    createAdminClient,
    createAnonClient,
    createUserClient,
    readLocalStack,
} from "../test-stack.ts";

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

interface SessionDto {
    readonly id: string;
    readonly title: string | null;
    readonly tutorId: string;
    readonly mode: string;
    readonly createdAt: string;
    readonly updatedAt: string;
}

interface SessionListBody {
    readonly sessions: readonly SessionDto[];
}

/** Куки как их видит клиент: имя → значение, без атрибутов. */
type Jar = Record<string, string>;

const EMAIL_PREFIX = `sessions-${randomUUID()}`;
const PASSWORD = `Sessions-${randomUUID()}-1`;
const CSRF_HEADER = "x-csrf-token";
/** Код Postgres «недостаточно прав»: у anon нет select-гранта на sessions. */
const INSUFFICIENT_PRIVILEGE = "42501";
const TUTOR_ID = "miya";
const MODE = "speaking";

let env: SupabaseEnv | undefined;

/** Отдаёт окружение стека и падает громко: пропуск тестов скрыл бы поломку окружения. */
function ctxEnv(): SupabaseEnv {
    if (env === undefined)
        throw new Error("local Supabase stack is not running: run npx supabase start");

    return env;
}

/** Поднимает приложение на случайном порту и возвращает адрес для запросов. */
async function startApp(): Promise<RunningApp> {
    const server = buildApp(undefined, ctxEnv()).listen(0);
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

/** Приложение живёт один тест: лимиты в памяти экземпляра не перетекают в соседние проверки. */
async function withApp(run: (app: RunningApp) => Promise<void>): Promise<void> {
    const running = await startApp();

    try {
        await run(running);
    } finally {
        await stopApp(running.server);
    }
}

/** Set-Cookie конкретной куки из ответа; undefined, если кука не выставлена. */
function setCookieHeader(response: Response, name: string): string | undefined {
    return response.headers.getSetCookie().find((header) => header.startsWith(`${name}=`));
}

/** Значение куки из Set-Cookie: от «имя=» до первого «;». */
function cookieValue(header: string): string {
    return header.slice(header.indexOf("=") + 1).split(";")[0];
}

/** Дополняет хранилище кук ответом: пустое значение снимает куку, как это делает браузер. */
function applyCookies(jar: Jar, response: Response): Jar {
    const next: Jar = { ...jar };

    for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";")[0];
        const name = pair.slice(0, pair.indexOf("=")).trim();
        const value = cookieValue(pair);

        if (value === "") delete next[name];
        else next[name] = value;
    }

    return next;
}

/** Заголовок Cookie из хранилища: браузерного поведения здесь нет, состав задаёт тест. */
function cookieHeader(jar: Jar): string {
    return Object.entries(jar)
        .map(([name, value]) => `${name}=${value}`)
        .join("; ");
}

/** Заголовки мутации: куки сессии, csrf-токен из них и same-origin Origin. */
function mutationHeaders(jar: Jar, baseUrl: string): Record<string, string> {
    return {
        cookie: cookieHeader(jar),
        [CSRF_HEADER]: jar[COOKIE_NAMES.csrfToken] ?? "",
        origin: baseUrl,
    };
}

/** Запрос-мутация с JSON-телом: PATCH, DELETE и POST отличаются только методом. */
function mutateJson(
    baseUrl: string,
    path: string,
    method: "PATCH" | "DELETE" | "POST",
    body: unknown,
    headers: Record<string, string>
): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

/** CSRF-пара как её соберёт фронтенд: токен берётся безопасным GET и лежит в куке. */
async function fetchCsrfPair(baseUrl: string): Promise<Jar> {
    const response = await fetch(`${baseUrl}/api/auth/csrf`);
    const header = setCookieHeader(response, COOKIE_NAMES.csrfToken);

    if (header === undefined) throw new Error("GET /api/auth/csrf не выставил csrf-куку");

    return { [COOKIE_NAMES.csrfToken]: cookieValue(header) };
}

function postJson(
    baseUrl: string,
    path: string,
    body: unknown,
    headers: Record<string, string>
): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
    });
}

/** Сессия в куках после логина: access, refresh и уже ротированный csrf. */
async function loginSession(baseUrl: string, email: string): Promise<Jar> {
    const pair = await fetchCsrfPair(baseUrl);
    const response = await postJson(
        baseUrl,
        "/api/auth/login",
        { email, password: PASSWORD },
        mutationHeaders(pair, baseUrl)
    );

    if (response.status !== 200)
        throw new Error(`логин тестового пользователя не удался: ${response.status}`);

    return applyCookies(pair, response);
}

/** Пользователь с подтверждённой почтой: пароль прогона один, аккаунт живёт до afterAll. */
async function createConfirmedUser(email: string): Promise<string> {
    const created = await createAdminClient().auth.admin.createUser({
        email,
        password: PASSWORD,
        email_confirm: true,
    });

    if (created.data.user === null)
        throw new Error("админ-создание пользователя не вернуло запись");

    return created.data.user.id;
}

/** Пара токенов прямо из GoTrue: для прямых RLS-проверок пользовательским клиентом. */
async function sessionPairFor(
    email: string
): Promise<{ accessToken: string; refreshToken: string }> {
    const { data, error } = await createAnonClient().auth.signInWithPassword({
        email,
        password: PASSWORD,
    });

    if (error !== null || data.session === null) {
        throw new Error("вход тестового пользователя не вернул сессию");
    }

    return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

function errorBody(body: unknown): ErrorEnvelopeBody {
    return body as ErrorEnvelopeBody;
}

/** Свежий аккаунт и его сессия в куках: каждый тест изолирован своим пользователем. */
async function freshUser(
    baseUrl: string
): Promise<{ readonly id: string; readonly email: string; readonly jar: Jar }> {
    const email = `${EMAIL_PREFIX}-u-${randomUUID()}@example.test`;
    const id = await createConfirmedUser(email);

    return { id, email, jar: await loginSession(baseUrl, email) };
}

/** Создаёт строку sessions сервисным клиентом: insert-грантов у authenticated нет (§16.5). */
async function insertSession(
    userId: string,
    createdAt: string,
    options: { tutorId?: string; mode?: string } = {}
): Promise<string> {
    const { data, error } = await createAdminClient()
        .from("sessions")
        .insert({
            user_id: userId,
            tutor_id: options.tutorId ?? TUTOR_ID,
            mode: options.mode ?? MODE,
            created_at: createdAt,
        })
        .select("id")
        .single();

    if (error !== null) throw error;

    return data.id;
}

/** Ожидаемый DTO из БД сервисным клиентом тем же порядком, что отдаёт маршрут: источник правды (§16.5). */
async function dbSessions(userId: string): Promise<SessionDto[]> {
    const { data, error } = await createAdminClient()
        .from("sessions")
        .select("id, user_id, title, tutor_id, mode, created_at, updated_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(50);

    if (error !== null) throw error;

    return data.map((row) => ({
        id: row.id,
        title: row.title,
        tutorId: row.tutor_id,
        mode: row.mode,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    }));
}

/** Строка сессии из БД сервисным клиентом: поля и владелец сверяются с источником правды (§16.5). */
async function dbSessionById(
    id: string
): Promise<{ readonly dto: SessionDto; readonly userId: string }> {
    const { data, error } = await createAdminClient()
        .from("sessions")
        .select("id, user_id, title, tutor_id, mode, created_at, updated_at")
        .eq("id", id)
        .single();

    if (error !== null) throw error;

    return {
        dto: {
            id: data.id,
            title: data.title,
            tutorId: data.tutor_id,
            mode: data.mode,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
        },
        userId: data.user_id,
    };
}

/** Сессия или null: после удаления источника правды уже нет. */
async function findSession(id: string): Promise<SessionDto | null> {
    const { data, error } = await createAdminClient()
        .from("sessions")
        .select("id, user_id, title, tutor_id, mode, created_at, updated_at")
        .eq("id", id)
        .maybeSingle();

    if (error !== null) throw error;

    if (data === null) return null;

    return {
        id: data.id,
        title: data.title,
        tutorId: data.tutor_id,
        mode: data.mode,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
    };
}

/** Урок в сессии: нужен для проверки каскада удаления и очистки истории. */
async function insertLesson(sessionId: string): Promise<string> {
    const { data, error } = await createAdminClient()
        .from("lessons")
        .insert({ session_id: sessionId, daily_minutes: 20 })
        .select("id")
        .single();

    if (error !== null) throw error;

    return data.id;
}

/** Сообщение в уроке: второй уровень каскада lessons → messages. */
async function insertMessage(lessonId: string, content = "hello there"): Promise<void> {
    const { error } = await createAdminClient()
        .from("messages")
        .insert({ lesson_id: lessonId, role: "user", content });

    if (error !== null) throw error;
}

/** Уроки и сообщения сессии: ими проверяются каскад удаления и очистка. */
async function historyCounts(
    sessionId: string
): Promise<{ readonly lessons: number; readonly messages: number }> {
    const admin = createAdminClient();
    const { data: lessonRows, error } = await admin
        .from("lessons")
        .select("id")
        .eq("session_id", sessionId);

    if (error !== null) throw error;

    const lessonIds = lessonRows.map((row) => row.id);

    if (lessonIds.length === 0) return { lessons: 0, messages: 0 };

    const { count, error: messagesError } = await admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .in("lesson_id", lessonIds);

    if (messagesError !== null) throw messagesError;

    return { lessons: lessonIds.length, messages: count ?? 0 };
}

/** Число сессий пользователя: проверка, что отклонённый запрос не оставил строк. */
async function sessionCount(userId: string): Promise<number> {
    const { count, error } = await createAdminClient()
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);

    if (error !== null) throw error;

    return count ?? 0;
}

/**
 * Поднимает квоту урока пользователю: тест проверяет переиспользование сессии и владение, а не дневной кап
 * free (1 урок в день), который исчерпывается созданием первой сессии. Значения заданы явно, поэтому триггер
 * провижининга их не перетирает.
 */
async function grantLessonQuota(
    userId: string,
    dailyLessons: number,
    monthlyLessons: number
): Promise<void> {
    const admin = createAdminClient();
    const created = await admin.rpc("get_or_create_entitlements", { p_user_id: userId });

    if (created.error !== null) throw created.error;

    const updated = await admin
        .from("entitlements")
        .update({ daily_lessons_limit: dailyLessons, monthly_lessons_limit: monthlyLessons })
        .eq("user_id", userId);

    if (updated.error !== null) throw updated.error;
}

/** Расход уроков за сегодня: по нему видно, вернулся ли резерв после сброса без урока (§16.6). */
async function lessonsUsedToday(userId: string): Promise<number> {
    const { data, error } = await createAdminClient()
        .from("usage_counters")
        .select("lessons_used")
        .eq("user_id", userId)
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error !== null) throw error;

    return data?.lessons_used ?? 0;
}

beforeAll(() => {
    const stack = readLocalStack();

    env = {
        SUPABASE_URL: stack.url,
        SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
        SUPABASE_SECRET_KEY: stack.secretKey,
    };
}, 30_000);

// ARCHITECT: уборка не должна прятать результат тестов: удаляются все аккаунты прогона по префиксу, а
// ошибка удаления гасится — иначе падение afterAll выглядело бы как падение проверок.
afterAll(async () => {
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    const stale = (data?.users ?? []).filter((user) => (user.email ?? "").startsWith(EMAIL_PREFIX));

    for (const user of stale) {
        await admin.auth.admin.deleteUser(user.id).catch(() => undefined);
    }
}, 30_000);

// ARCHITECT: локальный стек работает по http, поэтому Secure выключен на время теста; после каждого теста
// возвращаем fail-closed дефолт, как это делает csrf.test.ts.
beforeEach(() => {
    configureCookies({ secure: false });
});

afterEach(() => {
    configureCookies({ secure: true });
});

describe("GET /api/sessions", () => {
    it("возвращает следующую страницу владельца при совпадении дат и удалении границы", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const other = await freshUser(app.baseUrl);
            const at = "2026-11-18T10:00:00.123456Z";
            const ids = Array.from({ length: 51 }, () => randomUUID())
                .sort()
                .reverse();
            const admin = createAdminClient();
            const insert = await admin.from("sessions").insert(
                ids.map((id) => ({
                    id,
                    user_id: me.id,
                    tutor_id: TUTOR_ID,
                    mode: MODE,
                    created_at: at,
                }))
            );
            if (insert.error) throw insert.error;
            const previous = await insertSession(me.id, "2026-11-18T10:00:00.123455Z");
            await insertSession(other.id, "2026-11-17T10:00:00.000Z");
            const read = (suffix = "") =>
                fetch(`${app.baseUrl}/api/sessions${suffix}`, {
                    headers: { cookie: cookieHeader(me.jar) },
                });
            const first = (await (await read()).json()) as SessionListBody;
            expect(first.sessions.map((row) => row.id)).toEqual(ids.slice(0, 50));
            const last = first.sessions[49];
            const removed = await admin
                .from("sessions")
                .delete()
                .eq("user_id", me.id)
                .eq("id", last.id);
            if (removed.error) throw removed.error;
            const params = new URLSearchParams({ before: last.createdAt, beforeId: last.id });
            const rest = (await (await read("?" + params)).json()) as SessionListBody;
            expect(rest.sessions.map((row) => row.id)).toEqual([ids[50], previous]);
            expect((await read("?beforeId=" + last.id)).status).toBe(400);
            expect((await read("?before=invalid&beforeId=" + last.id)).status).toBe(400);
        });
    }, 30_000);

    it("3.1 отдаёт свои сессии порядком created_at desc, id desc, без названия и user_id", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            await insertSession(me.id, "2026-11-19T09:30:00.000Z");
            // равный created_at: пара проверяет вторичный ключ id desc
            await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            await insertSession(me.id, "2026-11-17T12:00:00.000Z", { mode: "grammar" });

            const response = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(me.jar) },
            });
            const body = (await response.json()) as SessionListBody;
            const expected = await dbSessions(me.id);

            expect(response.status).toBe(200);
            expect(body.sessions).toHaveLength(4);
            // ARCHITECT: PostgREST отдаёт timestamptz как «+00:00», поэтому порядок сверяем по инстантам.
            expect(body.sessions.map((session) => Date.parse(session.createdAt))).toEqual([
                Date.parse("2026-11-19T09:30:00.000Z"),
                Date.parse("2026-11-18T10:00:00.000Z"),
                Date.parse("2026-11-18T10:00:00.000Z"),
                Date.parse("2026-11-17T12:00:00.000Z"),
            ]);
            // при равном created_at uuid идёт по убыванию
            expect(body.sessions[1].id > body.sessions[2].id).toBe(true);
            expect(body.sessions[3].mode).toBe("grammar");
            // DTO совпадает с источником правды и не содержит названия/user_id
            expect(body.sessions).toEqual(expected);
            expect(Object.keys(body.sessions[0]).sort()).toEqual([
                "createdAt",
                "id",
                "mode",
                "title",
                "tutorId",
                "updatedAt",
            ]);
        });
    }, 30_000);

    it("3.2 cross-user: каждый видит только свои сессии", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            await insertSession(alice.id, "2026-11-18T10:00:00.000Z");
            await insertSession(bob.id, "2026-11-18T11:00:00.000Z");

            const aliceResponse = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(alice.jar) },
            });
            const bobResponse = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(bob.jar) },
            });
            const aliceBody = (await aliceResponse.json()) as SessionListBody;
            const bobBody = (await bobResponse.json()) as SessionListBody;

            expect(aliceBody.sessions).toEqual(await dbSessions(alice.id));
            expect(bobBody.sessions).toEqual(await dbSessions(bob.id));
            expect(aliceBody.sessions).toHaveLength(1);
            expect(bobBody.sessions).toHaveLength(1);
            expect(aliceBody.sessions[0].id).not.toBe(bobBody.sessions[0].id);
        });
    }, 30_000);

    it("3.3 отвечает 401 без access-куки безопасным конвертом", async () => {
        await withApp(async (app) => {
            const response = await fetch(`${app.baseUrl}/api/sessions`);
            const text = await response.text();
            const body = errorBody(JSON.parse(text));

            expect(response.status).toBe(401);
            expect(body.error.code).toBe("UNAUTHORIZED");
            expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
            expect(text).not.toContain("stack");
            expect(text).not.toContain("tutor_id");
        });
    }, 30_000);

    it("3.4 отвечает 401 на поддельную куку тем же телом, что без куки", async () => {
        await withApp(async (app) => {
            const sentinel = "forged-session-token-sentinel";
            const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

            try {
                const anonymous = await fetch(`${app.baseUrl}/api/sessions`);
                const anonymousBody = errorBody(await anonymous.json());
                const forged = await fetch(`${app.baseUrl}/api/sessions`, {
                    headers: { cookie: `${COOKIE_NAMES.accessToken}=${sentinel}` },
                });
                const forgedText = await forged.text();
                const forgedBody = errorBody(JSON.parse(forgedText));

                expect(forged.status).toBe(401);
                expect(forgedBody.error.code).toBe(anonymousBody.error.code);
                expect(forgedBody.error.message).toBe(anonymousBody.error.message);
                // ARCHITECT: токен не возвращается клиенту ни в теле, ни в заголовках, ни в логах (§16.11).
                expect(forgedText).not.toContain(sentinel);
                expect(JSON.stringify([...forged.headers.entries()])).not.toContain(sentinel);
                expect(errorSpy.mock.calls.flat().map(String).join("\n")).not.toContain(sentinel);
            } finally {
                errorSpy.mockRestore();
            }
        });
    }, 30_000);

    it("3.5 игнорирует клиентские ?userId и ?id: возвращает только свои сессии", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const aliceSessionId = await insertSession(alice.id, "2026-11-18T10:00:00.000Z");
            await insertSession(bob.id, "2026-11-18T11:00:00.000Z");

            const byUserId = await fetch(`${app.baseUrl}/api/sessions?userId=${bob.id}`, {
                headers: { cookie: cookieHeader(alice.jar) },
            });
            const byId = await fetch(`${app.baseUrl}/api/sessions?id=${bob.id}`, {
                headers: { cookie: cookieHeader(alice.jar) },
            });
            const byUserIdBody = (await byUserId.json()) as SessionListBody;
            const byIdBody = (await byId.json()) as SessionListBody;

            expect(byUserId.status).toBe(200);
            expect(byId.status).toBe(200);
            expect(byUserIdBody.sessions).toEqual(await dbSessions(alice.id));
            expect(byIdBody.sessions).toEqual(await dbSessions(alice.id));
            expect(byUserIdBody.sessions.map((session) => session.id)).toEqual([aliceSessionId]);
        });
    }, 30_000);

    it("3.6 ограничивает чтение шестьюдесятью запросами за 15 минут", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const headers = { cookie: cookieHeader(me.jar) };
            const attempted: number[] = [];

            for (let attempt = 0; attempt < 60; attempt += 1) {
                const response = await fetch(`${app.baseUrl}/api/sessions`, { headers });

                attempted.push(response.status);
            }

            const limited = await fetch(`${app.baseUrl}/api/sessions`, { headers });
            const limitedText = await limited.text();

            expect(attempted).toEqual(Array.from({ length: 60 }, () => 200));
            expect(limited.status).toBe(429);
            expect(errorBody(JSON.parse(limitedText)).error.code).toBe("RATE_LIMITED");
            expect(limited.headers.get("retry-after")).toBeTruthy();
            expect(limitedText).not.toContain("stack");
        });
    }, 60_000);

    it("3.7 пустой список отдаёт { sessions: [] }", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const response = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(me.jar) },
            });
            const body = (await response.json()) as SessionListBody;

            expect(response.status).toBe(200);
            expect(body).toEqual({ sessions: [] });
        });
    }, 30_000);
});

describe("RLS таблицы sessions", () => {
    it("3.8 своя выборка видна, чужая пуста, аноним получает 42501", async () => {
        const mineEmail = `${EMAIL_PREFIX}-rls-mine-${randomUUID()}@example.test`;
        const foreignEmail = `${EMAIL_PREFIX}-rls-foreign-${randomUUID()}@example.test`;
        const mineId = await createConfirmedUser(mineEmail);
        const foreignId = await createConfirmedUser(foreignEmail);
        await insertSession(mineId, "2026-11-18T10:00:00.000Z");
        await insertSession(foreignId, "2026-11-18T11:00:00.000Z");

        const tokens = await sessionPairFor(mineEmail);
        const user = createUserClient(tokens.accessToken);

        const own = await user.from("sessions").select("id").eq("user_id", mineId);
        const foreign = await user.from("sessions").select("id").eq("user_id", foreignId);
        const anonymous = await createAnonClient().from("sessions").select("id");

        // ARCHITECT: политика select-own отдаёт только строки с user_id = auth.uid(); у anon нет select-гранта (§16.5).
        expect(own.error).toBeNull();
        expect(own.data).toHaveLength(1);
        expect(foreign.error).toBeNull();
        expect(foreign.data).toHaveLength(0);
        expect(anonymous.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    }, 30_000);
});

describe("POST /api/sessions", () => {
    it("3.1 создаёт сессию: 201, DTO совпадает с БД, владелец — из токена", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const response = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "miya", mode: "speaking" },
                mutationHeaders(me.jar, app.baseUrl)
            );
            const body = (await response.json()) as { session: SessionDto };
            const stored = await dbSessionById(body.session.id);

            expect(response.status).toBe(201);
            expect(body.session).toEqual(stored.dto);
            expect(stored.userId).toBe(me.id);
            expect(Object.keys(body.session).sort()).toEqual([
                "createdAt",
                "id",
                "mode",
                "title",
                "tutorId",
                "updatedAt",
            ]);
        });
    }, 30_000);

    it("3.2 отклоняет 400: лишнее поле, пустой tutorId и значения вне allowlist", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const invalidBodies: readonly unknown[] = [
                // ARCHITECT: чужой userId в теле — лишнее поле: strictObject отклоняет его до записи.
                {
                    tutorId: "miya",
                    mode: "speaking",
                    userId: "a1b2c3d4-0001-4000-8000-000000000001",
                },
                { tutorId: "", mode: "speaking" },
                { tutorId: "miya", mode: "listening" },
                { tutorId: "someone-else", mode: "speaking" },
                { mode: "speaking" },
                { tutorId: "miya" },
            ];

            for (const body of invalidBodies) {
                const response = await postJson(
                    app.baseUrl,
                    "/api/sessions",
                    body,
                    mutationHeaders(me.jar, app.baseUrl)
                );

                expect(response.status).toBe(400);
                expect(errorBody(await response.json()).error.code).toBe("BAD_REQUEST");
            }

            // ни один отклонённый запрос не дошёл до записи
            expect(await sessionCount(me.id)).toBe(0);
        });
    }, 30_000);

    it("3.3 отвечает 401 без куки и на поддельный токен, не светя его", async () => {
        await withApp(async (app) => {
            const pair = await fetchCsrfPair(app.baseUrl);
            const sentinel = "forged-create-session-sentinel";
            const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
            const body = { tutorId: "miya", mode: "speaking" };

            try {
                const anonymous = await postJson(
                    app.baseUrl,
                    "/api/sessions",
                    body,
                    mutationHeaders(pair, app.baseUrl)
                );
                const anonymousBody = errorBody(await anonymous.json());
                const forgedJar = { ...pair, [COOKIE_NAMES.accessToken]: sentinel };
                const forged = await postJson(
                    app.baseUrl,
                    "/api/sessions",
                    body,
                    mutationHeaders(forgedJar, app.baseUrl)
                );
                const forgedText = await forged.text();
                const forgedBody = errorBody(JSON.parse(forgedText));

                expect(anonymous.status).toBe(401);
                expect(forged.status).toBe(401);
                expect(forgedBody.error.code).toBe(anonymousBody.error.code);
                expect(forgedBody.error.message).toBe(anonymousBody.error.message);
                // ARCHITECT: токен не возвращается клиенту ни в теле, ни в заголовках, ни в логах (§16.11).
                expect(forgedText).not.toContain(sentinel);
                expect(JSON.stringify([...forged.headers.entries()])).not.toContain(sentinel);
                expect(errorSpy.mock.calls.flat().map(String).join("\n")).not.toContain(sentinel);
            } finally {
                errorSpy.mockRestore();
            }
        });
    }, 30_000);
    it("3.4 отвечает 403 без CSRF-пары и не создаёт строку", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const response = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "miya", mode: "speaking" },
                { cookie: cookieHeader(me.jar), origin: app.baseUrl }
            );
            const text = await response.text();

            expect(response.status).toBe(403);
            expect(errorBody(JSON.parse(text)).error.code).toBe("FORBIDDEN");
            expect(await sessionCount(me.id)).toBe(0);
        });
    }, 30_000);

    it("3.5 чужой userId в теле отсекается, созданная строка принадлежит владельцу токена", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const tampered = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "miya", mode: "speaking", userId: bob.id },
                mutationHeaders(alice.jar, app.baseUrl)
            );

            expect(tampered.status).toBe(400);

            const created = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "nova", mode: "grammar" },
                mutationHeaders(alice.jar, app.baseUrl)
            );
            const body = (await created.json()) as { session: SessionDto };

            expect(created.status).toBe(201);
            expect((await dbSessionById(body.session.id)).userId).toBe(alice.id);

            const bobView = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(bob.jar) },
            });
            const bobBody = (await bobView.json()) as SessionListBody;

            expect(bobBody.sessions).toHaveLength(0);
            expect(await sessionCount(bob.id)).toBe(0);
        });
    }, 30_000);

    it("3.6 повторная пара переиспользует сессию, другая пара и чужой пользователь — нет", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const stranger = await freshUser(app.baseUrl);
            // ARCHITECT: тест создаёт две сессии одного ученика: дневной кап free (1) поднят явно, иначе вторая
            // сессия упёрлась бы в квоту урока, а проверяются переиспользование и владение.
            await grantLessonQuota(me.id, 5, 60);
            const headers = mutationHeaders(me.jar, app.baseUrl);
            const pair = { tutorId: "miya", mode: "speaking" };

            const first = await postJson(app.baseUrl, "/api/sessions", pair, headers);
            const firstBody = (await first.json()) as { readonly session: SessionDto };
            const repeat = await postJson(app.baseUrl, "/api/sessions", pair, headers);
            const repeatBody = (await repeat.json()) as { readonly session: SessionDto };

            // Первая пара создаёт сессию, повтор возвращает её же, а не новую строку.
            expect(first.status).toBe(201);
            expect(repeat.status).toBe(200);
            expect(repeatBody.session.id).toBe(firstBody.session.id);

            // Другая пара — отдельная сессия того же пользователя.
            const other = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "max", mode: "grammar" },
                headers
            );
            const otherBody = (await other.json()) as { readonly session: SessionDto };

            expect(other.status).toBe(201);
            expect(otherBody.session.id).not.toBe(firstBody.session.id);
            expect(await sessionCount(me.id)).toBe(2);

            // Чужой пользователь с той же парой получает свою сессию: чужая не переиспользуется.
            const strangerHeaders = mutationHeaders(stranger.jar, app.baseUrl);
            const foreign = await postJson(app.baseUrl, "/api/sessions", pair, strangerHeaders);
            const foreignBody = (await foreign.json()) as { readonly session: SessionDto };

            expect(foreign.status).toBe(201);
            expect(foreignBody.session.id).not.toBe(firstBody.session.id);

            // И не отдаётся в списке: владение проверяется на сервере.
            const list = await fetch(`${app.baseUrl}/api/sessions`, {
                headers: { cookie: cookieHeader(stranger.jar) },
            });
            const listBody = (await list.json()) as SessionListBody;

            expect(listBody.sessions.map((session) => session.id)).not.toContain(
                firstBody.session.id
            );
            expect(await sessionCount(stranger.id)).toBe(1);
        });
    }, 60_000);

    // ARCHITECT: негатив квоты урока: создание сессии сразу пишет первый урок, поэтому вторая сессия дня
    // упирается в дневной кап и отклоняется кодом урока, а не создаёт строку.
    it("3.6б второй урок сверх дневного лимита — 429 LESSON_QUOTA, новой сессии нет", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const headers = mutationHeaders(me.jar, app.baseUrl);

            const first = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "miya", mode: "speaking" },
                headers
            );

            expect(first.status).toBe(201);

            // Другая пара — это новая сессия с новым уроком: дневной кап free (1 урок) уже израсходован.
            const second = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "max", mode: "grammar" },
                headers
            );

            expect(second.status).toBe(429);
            expect(errorBody(await second.json()).error.code).toBe("LESSON_QUOTA");
            // Отказ не оставил ни второй сессии, ни её урока.
            expect(await sessionCount(me.id)).toBe(1);
        });
    }, 30_000);

    // ARCHITECT: негатив месячной грани: дневной кап поднят, но месячный ноль — отказ приходит из месячной
    // ветки reserve_lesson и несёт свой код, чтобы клиент показал строку про уроки месяца.
    it("3.6в исчерпан месячный лимит урока — 429 LESSON_QUOTA_MONTHLY", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            await grantLessonQuota(me.id, 5, 0);

            const response = await postJson(
                app.baseUrl,
                "/api/sessions",
                { tutorId: "miya", mode: "speaking" },
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(response.status).toBe(429);
            expect(errorBody(await response.json()).error.code).toBe("LESSON_QUOTA_MONTHLY");
            expect(await sessionCount(me.id)).toBe(0);
        });
    }, 30_000);

    it("3.7 гранты: authenticated не может insert, запись делает только service-role", async () => {
        const email = `${EMAIL_PREFIX}-grants-${randomUUID()}@example.test`;
        const userId = await createConfirmedUser(email);
        const tokens = await sessionPairFor(email);
        const user = createUserClient(tokens.accessToken);

        const inserted = await user
            .from("sessions")
            .insert({ user_id: userId, tutor_id: TUTOR_ID, mode: MODE })
            .select("id");

        expect(inserted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
        expect(await sessionCount(userId)).toBe(0);
    }, 30_000);
});

describe("PATCH /api/sessions/:id", () => {
    it("3.1 переименование: 200, название в БД и в DTO, владелец и режим не меняются", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "Подготовка к собеседованию" },
                mutationHeaders(me.jar, app.baseUrl)
            );
            const body = (await response.json()) as { session: SessionDto };
            const stored = await dbSessionById(sessionId);

            expect(response.status).toBe(200);
            expect(body.session).toEqual(stored.dto);
            expect(stored.dto.title).toBe("Подготовка к собеседованию");
            expect(stored.dto.tutorId).toBe(TUTOR_ID);
            expect(stored.dto.mode).toBe(MODE);
            expect(stored.userId).toBe(me.id);
            expect(Object.keys(body.session).sort()).toEqual([
                "createdAt",
                "id",
                "mode",
                "title",
                "tutorId",
                "updatedAt",
            ]);
        });
    }, 30_000);

    it("3.2 смена репетитора: меняется только tutor_id, режим остаётся прежним", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { tutorId: "nova" },
                mutationHeaders(me.jar, app.baseUrl)
            );
            const body = (await response.json()) as { session: SessionDto };
            const stored = await dbSessionById(sessionId);

            expect(response.status).toBe(200);
            expect(body.session.tutorId).toBe("nova");
            expect(stored.dto.tutorId).toBe("nova");
            expect(stored.dto.mode).toBe(MODE);
            expect(stored.dto.title).toBeNull();
        });
    }, 30_000);

    it("3.3 пробелы вокруг названия обрезаются, название из одних пробелов снимает его", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const headers = mutationHeaders(me.jar, app.baseUrl);

            await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "  План на неделю  " },
                headers
            );
            expect((await dbSessionById(sessionId)).dto.title).toBe("План на неделю");

            const cleared = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "   " },
                headers
            );
            const body = (await cleared.json()) as { session: SessionDto };

            expect(cleared.status).toBe(200);
            expect(body.session.title).toBeNull();
            expect((await dbSessionById(sessionId)).dto.title).toBeNull();
        });
    }, 30_000);

    it("3.4 граница названия: 80 символов приняты, 81 отклонён", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const headers = mutationHeaders(me.jar, app.baseUrl);
            const accepted = "x".repeat(80);
            const rejected = "x".repeat(81);

            const ok = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: accepted },
                headers
            );
            const over = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: rejected },
                headers
            );

            expect(ok.status).toBe(200);
            expect(over.status).toBe(400);
            expect(errorBody(await over.json()).error.code).toBe("BAD_REQUEST");
            // CHECK длины в схеме и схема тела совпадают: слишком длинное название в БД не попало
            expect((await dbSessionById(sessionId)).dto.title).toBe(accepted);
        });
    }, 30_000);

    it("3.5 400: пустое тело, лишние поля, репетитор вне allowlist — строка не меняется", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const headers = mutationHeaders(me.jar, app.baseUrl);
            const invalidBodies: readonly unknown[] = [
                {},
                { userId: bob.id },
                { title: "ок", mode: "grammar" },
                { tutorId: "someone-else" },
                { title: 42 },
                { unknown: true },
            ];

            for (const body of invalidBodies) {
                const response = await mutateJson(
                    app.baseUrl,
                    `/api/sessions/${sessionId}`,
                    "PATCH",
                    body,
                    headers
                );

                expect(response.status).toBe(400);
                expect(errorBody(await response.json()).error.code).toBe("BAD_REQUEST");
            }

            const stored = await dbSessionById(sessionId);

            expect(stored.dto.title).toBeNull();
            expect(stored.dto.tutorId).toBe(TUTOR_ID);
            expect(stored.dto.mode).toBe(MODE);
        });
    }, 30_000);

    it("3.6 чужая сессия: 404 и её строка не меняется", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const bobSessionId = await insertSession(bob.id, "2026-11-18T10:00:00.000Z");
            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${bobSessionId}`,
                "PATCH",
                { title: "чужое название" },
                mutationHeaders(alice.jar, app.baseUrl)
            );

            expect(response.status).toBe(404);
            expect((await dbSessionById(bobSessionId)).dto.title).toBeNull();
        });
    }, 30_000);

    it("3.7 401 без куки, 403 без CSRF, несуществующий id — 404", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            // ARCHITECT: аноним проходит CSRF-пару (иначе первый барьер — 403), но без access-куки получает 401.
            const pair = await fetchCsrfPair(app.baseUrl);
            const anonymous = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "без куки" },
                mutationHeaders(pair, app.baseUrl)
            );
            const withoutCsrf = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "без csrf" },
                { cookie: cookieHeader(me.jar), origin: app.baseUrl }
            );
            const missing = await mutateJson(
                app.baseUrl,
                `/api/sessions/${randomUUID()}`,
                "PATCH",
                { title: "нет такой" },
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(anonymous.status).toBe(401);
            expect(withoutCsrf.status).toBe(403);
            expect(missing.status).toBe(404);
            expect((await dbSessionById(sessionId)).dto.title).toBeNull();
        });
    }, 30_000);
});

describe("DELETE /api/sessions/:id", () => {
    it("3.1 удаляет сессию с уроками и сообщениями, а чужая отвечает 404 и остаётся", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const sessionId = await insertSession(alice.id, "2026-11-18T10:00:00.000Z");
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId);
            expect(await historyCounts(sessionId)).toEqual({ lessons: 1, messages: 1 });

            const foreign = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                mutationHeaders(bob.jar, app.baseUrl)
            );

            expect(foreign.status).toBe(404);
            expect(await findSession(sessionId)).not.toBeNull();

            const removed = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                mutationHeaders(alice.jar, app.baseUrl)
            );

            expect(removed.status).toBe(200);
            expect(await findSession(sessionId)).toBeNull();
            // каскад: уроки и сообщения уходят вместе с сессией
            expect(await historyCounts(sessionId)).toEqual({ lessons: 0, messages: 0 });
            expect(await sessionCount(alice.id)).toBe(0);
        });
    }, 30_000);

    it("3.2 401 без куки, 403 без CSRF, повторное удаление — 404", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            // ARCHITECT: аноним проходит CSRF-пару (иначе первый барьер — 403), но без access-куки получает 401.
            const pair = await fetchCsrfPair(app.baseUrl);
            const anonymous = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                mutationHeaders(pair, app.baseUrl)
            );
            const withoutCsrf = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                { cookie: cookieHeader(me.jar), origin: app.baseUrl }
            );

            expect(anonymous.status).toBe(401);
            expect(withoutCsrf.status).toBe(403);
            expect(await findSession(sessionId)).not.toBeNull();

            const first = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                mutationHeaders(me.jar, app.baseUrl)
            );
            const second = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "DELETE",
                undefined,
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(first.status).toBe(200);
            expect(second.status).toBe(404);
        });
    }, 30_000);
});

describe("POST /api/sessions/:id/reset", () => {
    it("3.1 очищает уроки и сообщения, сессия, название и владелец остаются", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const headers = mutationHeaders(me.jar, app.baseUrl);
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId);
            await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}`,
                "PATCH",
                { title: "Английский по утрам" },
                headers
            );

            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                headers
            );
            const stored = await findSession(sessionId);

            expect(response.status).toBe(200);
            expect(stored?.title).toBe("Английский по утрам");
            expect(await sessionCount(me.id)).toBe(1);
            // ARCHITECT: вместо удалённой истории сервер пишет приветствие режима — один урок с одной репликой,
            // как обещает интерфейс («останется приветствие выбранного режима»).
            expect(await historyCounts(sessionId)).toEqual({ lessons: 1, messages: 1 });
        });
    }, 30_000);

    it("3.2 чужая сессия: 404 и её история не тронута", async () => {
        await withApp(async (app) => {
            const alice = await freshUser(app.baseUrl);
            const bob = await freshUser(app.baseUrl);
            const bobSessionId = await insertSession(bob.id, "2026-11-18T10:00:00.000Z");
            const lessonId = await insertLesson(bobSessionId);

            await insertMessage(lessonId);

            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${bobSessionId}/reset`,
                "POST",
                {},
                mutationHeaders(alice.jar, app.baseUrl)
            );

            expect(response.status).toBe(404);
            expect(await historyCounts(bobSessionId)).toEqual({ lessons: 1, messages: 1 });
            expect(await findSession(bobSessionId)).not.toBeNull();
        });
    }, 30_000);

    it("3.3 401 без куки, 403 без CSRF, несуществующий id — 404", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);
            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId);

            // ARCHITECT: аноним проходит CSRF-пару (иначе первый барьер — 403), но без access-куки получает 401.
            const pair = await fetchCsrfPair(app.baseUrl);
            const anonymous = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                mutationHeaders(pair, app.baseUrl)
            );
            const withoutCsrf = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                { cookie: cookieHeader(me.jar), origin: app.baseUrl }
            );
            const missing = await mutateJson(
                app.baseUrl,
                `/api/sessions/${randomUUID()}/reset`,
                "POST",
                {},
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(anonymous.status).toBe(401);
            expect(withoutCsrf.status).toBe(403);
            expect(missing.status).toBe(404);
            // ни один отклонённый запрос не тронул историю
            expect(await historyCounts(sessionId)).toEqual({ lessons: 1, messages: 1 });
        });
    }, 30_000);

    // ARCHITECT: негатив квоты на сброс: резерв берётся ДО очистки, поэтому исчерпанный дневной лимит отвечает
    // 429 кодом урока и оставляет прежнюю историю — строк в lessons не прибавилось и старые не удалены.
    it("3.4 reset при исчерпанном дневном лимите — 429 LESSON_QUOTA, история не изменилась", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);

            // Дневной кап 0: первый же резерв урока упирается в дневную грань.
            await grantLessonQuota(me.id, 0, 60);

            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId);

            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(response.status).toBe(429);
            expect(errorBody(await response.json()).error.code).toBe("LESSON_QUOTA");
            // Отказ не удалил и не создал строк: история та же.
            expect(await historyCounts(sessionId)).toEqual({ lessons: 1, messages: 1 });
            expect(await findSession(sessionId)).not.toBeNull();
        });
    }, 30_000);

    // ARCHITECT: позитив квоты на сброс: при свободном лимите резерв берётся, старая история уходит, а вместо неё
    // появляется один новый урок с приветствием режима.
    it("3.5 reset при свободной квоте создаёт новый урок с приветствием", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);

            await grantLessonQuota(me.id, 5, 60);

            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z");
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId, "старая реплика");

            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                mutationHeaders(me.jar, app.baseUrl)
            );
            const stored = await findSession(sessionId);

            expect(response.status).toBe(200);
            expect(stored).not.toBeNull();
            // Старая история заменена одним уроком с одной репликой приветствия.
            expect(await historyCounts(sessionId)).toEqual({ lessons: 1, messages: 1 });
            expect(await sessionCount(me.id)).toBe(1);
        });
    }, 30_000);

    // ARCHITECT: репетитор вне allowlist (старая строка БД): урок с приветствием не создаётся, поэтому резерв
    // урока, взятый до очистки, возвращается — сброс без урока не должен съедать квоту (§16.6).
    it("3.6 репетитор вне allowlist: сброс не съедает резерв урока", async () => {
        await withApp(async (app) => {
            const me = await freshUser(app.baseUrl);

            await grantLessonQuota(me.id, 5, 60);

            const sessionId = await insertSession(me.id, "2026-11-18T10:00:00.000Z", {
                tutorId: "legacy-tutor",
            });
            const lessonId = await insertLesson(sessionId);

            await insertMessage(lessonId, "старая реплика");

            const response = await mutateJson(
                app.baseUrl,
                `/api/sessions/${sessionId}/reset`,
                "POST",
                {},
                mutationHeaders(me.jar, app.baseUrl)
            );

            expect(response.status).toBe(200);
            // История очищена, нового урока нет: репетитора вне allowlist каталог не знает.
            expect(await historyCounts(sessionId)).toEqual({ lessons: 0, messages: 0 });
            // Резерв урока возвращён: сброс не съел квоту.
            expect(await lessonsUsedToday(me.id)).toBe(0);
        });
    }, 30_000);
});
