// ARCHITECT: единый конверт ошибок для всех серверных модулей, чтобы формат не расползся по файлам;
// коды мапит фронтенд-адаптер в i18n, а message — безопасный общий текст, не для прямого показа.
import type { Response } from "express";

export type ErrorCode =
    | "NOT_FOUND"
    | "BAD_REQUEST"
    | "UNAUTHORIZED"
    | "PAYLOAD_TOO_LARGE"
    | "RATE_LIMITED"
    | "FORBIDDEN"
    | "LESSON_CLOSED"
    | "LESSON_OPEN"
    // ARCHITECT: квота уроков исчерпана (дневная или месячная): отдельный код нужен клиенту, чтобы показать
    // тихую строку о лимите урока и ссылку на подписку, а не общий лимит сообщений. Сообщение дневной и
    // месячной грани разное, поэтому и код разный: клиент выбирает строку по коду, а не по догадке.
    | "LESSON_QUOTA"
    | "LESSON_QUOTA_MONTHLY"
    // ARCHITECT: конфликт параллельной записи состояния урока: строка обновления не нашла прежнюю rev. Отдельный
    // код нужен клиенту, чтобы перечитать историю, а не показать общую ошибку (§ ТЗ-30).
    | "LESSON_CONFLICT"
    | "NO_OFFER"
    | "CHAT_COOLDOWN"
    | "PRACTICE_PLACEMENT_REQUIRED"
    | "PRACTICE_BUSY"
    | "PRACTICE_SERVICE"
    | "PRACTICE_UNCONFIRMED"
    | "INTERNAL";

export interface ErrorEnvelope {
    readonly error: {
        readonly code: ErrorCode;
        readonly message: string;
        readonly requestId: string;
    };
}

// ARCHITECT: сообщение — безопасный общий текст на английском, не для прямого показа пользователю:
// фронтенд-адаптер в Ф3 мапит code в i18n, поэтому внутренние детали в тело ошибки не попадают.
const ERROR_MESSAGES: Record<ErrorCode, string> = {
    NOT_FOUND: "Resource not found",
    BAD_REQUEST: "Request could not be processed",
    // ARCHITECT: текст общий для неверных учётных данных и отсутствующей сессии: по разнице сообщений
    // аккаунты не энумерируются (§16.4).
    UNAUTHORIZED: "Unauthorized",
    PAYLOAD_TOO_LARGE: "Request payload is too large",
    RATE_LIMITED: "Too many requests",
    FORBIDDEN: "Request forbidden",
    // ARCHITECT: урок закрыт: ход не принимается, потому что итог уже записан. Отдельный код нужен клиенту,
    // чтобы показать терминальное состояние, а не общую ошибку.
    LESSON_CLOSED: "Lesson is closed",
    // ARCHITECT: урок ещё открыт: новый урок не начинают поверх идущего — клиент ждёт закрытия или офера.
    LESSON_OPEN: "Lesson is still open",
    LESSON_QUOTA: "Lesson quota exhausted",
    LESSON_QUOTA_MONTHLY: "Monthly lesson quota exhausted",
    LESSON_CONFLICT: "Lesson state changed concurrently",
    // ARCHITECT: офера закрепления нет: продлевать нечего — урок либо идёт, либо уже закрыт. Отдельный код
    // нужен клиенту, чтобы не предлагать продление без офера.
    NO_OFFER: "No wrap offer",
    // ARCHITECT: пауза за грубость: отдельный код нужен клиенту, чтобы показать отсчёт, а не общую ошибку
    // лимита. Текст безопасный и без деталей сессии (§16.11).
    CHAT_COOLDOWN: "Chat is paused",
    PRACTICE_PLACEMENT_REQUIRED: "Complete placement before starting a lesson",
    PRACTICE_BUSY: "Lesson temporarily unavailable",
    PRACTICE_SERVICE: "Lesson service unavailable",
    PRACTICE_UNCONFIRMED: "Lesson update could not be confirmed",
    INTERNAL: "Internal server error",
};

// ARCHITECT: requestId читается из заголовка ответа, а не из res.locals: заголовок уже выставлен
// middleware, поэтому конверт одинаков у 404-fallback и у обработчика ошибок.
export function errorEnvelope(code: ErrorCode, res: Response): ErrorEnvelope {
    return {
        error: {
            code,
            message: ERROR_MESSAGES[code],
            requestId: String(res.getHeader("x-request-id") ?? ""),
        },
    };
}
