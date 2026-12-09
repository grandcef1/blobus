// ARCHITECT: лимиты живут в общем Postgres-хранилище, потому что инстансы Vercel не делят память: атомарный
// RPC rate_limit_hit (миграция 2026-12-10) считает попадания одной строкой таблицы public.rate_limits, поэтому
// окно переживает cold start и видно всем инстансам. Memory-хранилище ниже годится только для dev и юнит-тестов.
import type { NextFunction, Request, RequestHandler, Response } from "express";

import { COOKIE_NAMES, getCookie } from "./cookies.ts";
import { errorEnvelope } from "./http.ts";
import type { SupabaseServerClient } from "./supabase.ts";

export interface RateLimitStore {
    /** Одно попадание в окне: true — запрос в пределах лимита, false — лимит исчерпан. */
    hit(key: string, windowMs: number, max: number): Promise<boolean>;
}

/** Ключ лимита по запросу: решает тот, кто знает, по кому делить счётчик (пользователь или адрес). */
export type RateLimitKey = (req: Request) => string;

interface MemoryEntry {
    count: number;
    resetAt: number;
}

export interface RateLimiterOptions {
    readonly store: RateLimitStore;
    readonly windowMs: number;
    readonly max: number;
    /** Ключ лимита: chat/auth/sessions задают его функцией; старые роутеры — статичным scope. */
    readonly keyOf?: RateLimitKey;
    // ARCHITECT: scope — обратная совместимость для роутеров вне этого ТЗ (placement, profile, settings…):
    // они по-прежнему считают `${scope}:${ip}`. Новые точки входа обязаны передавать keyOf.
    readonly scope?: string;
}

// ARCHITECT: уборка ленивая и без таймеров: в serverless таймеры не живут между запросами, а лимит
// размера защищает память от раздувания уникальными ключами.
export function createMemoryRateLimitStore(maxEntries = 10000): RateLimitStore {
    const entries = new Map<string, MemoryEntry>();

    function prune(now: number): void {
        if (entries.size <= maxEntries) return;

        for (const [key, entry] of entries) {
            if (entry.resetAt <= now) entries.delete(key);
        }

        if (entries.size <= maxEntries) return;

        // ARCHITECT: если истёкших нет, вытесняются записи с наименьшим resetAt: активные счётчики
        // выживают, а память не растёт бесконечно.
        const overflow = [...entries.entries()]
            .sort((left, right) => left[1].resetAt - right[1].resetAt)
            .slice(0, entries.size - maxEntries);

        for (const [key] of overflow) entries.delete(key);
    }

    return {
        async hit(key: string, windowMs: number, max: number): Promise<boolean> {
            const now = Date.now();
            const current = entries.get(key);
            let count: number;

            if (current === undefined || current.resetAt <= now) {
                count = 1;
                entries.set(key, { count, resetAt: now + windowMs });
                prune(now);
            } else {
                count = current.count + 1;
                current.count = count;
            }

            return count <= max;
        },
    };
}

// ARCHITECT: сбой БД пробрасывается исключением, а middleware уходит в fail-closed: лимитер не пропускает
// поток, если общий счётчик недоступен. Значение RPC — boolean; отсутствие true считается отказом.
export function createPostgresRateLimitStore(client: SupabaseServerClient): RateLimitStore {
    return {
        async hit(key: string, windowMs: number, max: number): Promise<boolean> {
            const { data, error } = await client.rpc("rate_limit_hit", {
                p_key: key,
                p_window_ms: windowMs,
                p_max: max,
            });

            if (error !== null) throw error;

            return data === true;
        },
    };
}

// ARCHITECT: ключ строится до проверки токена, поэтому subject берётся из непроверенной куки: подпись решает
// verifyAccessToken в обработчике, а здесь важно лишь, чей это счётчик. Битый или чужой токен — как аноним.
export function tokenSubject(req: Request): string | null {
    const token = getCookie(req, COOKIE_NAMES.accessToken);

    if (token === undefined) return null;

    const claims = token.split(".")[1];

    if (claims === undefined) return null;

    try {
        const parsed = JSON.parse(Buffer.from(claims, "base64url").toString("utf8")) as {
            sub?: unknown;
        };

        return typeof parsed.sub === "string" && parsed.sub !== "" ? parsed.sub : null;
    } catch {
        return null;
    }
}

/** Ключ только по адресу: auth-эндпоинты перебирают вход на конкретный адрес, а не пользователя. */
export function ipKey(prefix: string): RateLimitKey {
    return (req) => `${prefix}:${req.ip ?? "unknown"}`;
}

/** Ключ по пользователю, иначе по адресу: за NAT лимит не делится на всех. */
export function userIpKey(prefix: string): RateLimitKey {
    return (req) => {
        const userId = tokenSubject(req);

        return userId === null ? `${prefix}:ip:${req.ip ?? "unknown"}` : `${prefix}:${userId}`;
    };
}

/** Ключ чтения: пользователь предпочтительнее адреса, аноним считается по адресу. */
export function readKey(req: Request): string {
    return `read:${tokenSubject(req) ?? req.ip ?? "unknown"}`;
}

// ARCHITECT: фиксированное окно достаточно для защиты от перебора, поэтому сглаживание не добавляется.
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
    const { store, windowMs, max, keyOf, scope } = options;
    const keyOfRequest: RateLimitKey =
        keyOf ?? ((req) => `${scope ?? "unknown"}:${req.ip ?? "unknown"}`);

    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const allowed = await store.hit(keyOfRequest(req), windowMs, max);

            if (allowed) {
                next();

                return;
            }

            // ARCHITECT: точный остаток окна store не отдаёт (только да/нет), поэтому Retry-After — длина окна.
            res.setHeader("Retry-After", String(Math.max(1, Math.ceil(windowMs / 1000))));
            res.status(429).json(errorEnvelope("RATE_LIMITED", res));
        } catch (error) {
            // ARCHITECT: fail-closed — сбой хранилища не открывает доступ: запрос получает 429, а в лог уходит
            // одна строка без текста ошибки и PII (§16.11).
            console.error(
                JSON.stringify({
                    level: "error",
                    msg: "rate_limit.store_failed",
                    requestId: String(res.getHeader("x-request-id") ?? ""),
                    errorName: error instanceof Error ? error.name : "UnknownError",
                })
            );

            res.setHeader("Retry-After", "1");
            res.status(429).json(errorEnvelope("RATE_LIMITED", res));
        }
    };
}
