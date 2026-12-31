// ARCHITECT: persist хранит только мок-пользователя. В реальном режиме локальное хранилище
// передаёт соседним вкладкам сигнал смены сессии, а данные всегда приходят по HttpOnly-куке.
// ARCHITECT: у состояния явные фазы: resolving (сессия проверяется) → authenticated | anonymous.
// Пока идёт resolving, экраны входа и /app показывают лоадер и не рендерят форму — иначе при
// валидной куке пользователь сначала видел бы форму входа и только потом приложение (мигание).

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
    completeOnboarding as completeOnboardingRequest,
    fetchCurrentUser,
    fetchLandingSession,
    handleOAuthRedirect,
    signIn as signInRequest,
    signInWithGoogle as signInWithGoogleRequest,
    signOut as signOutRequest,
    signUp as signUpRequest,
    USE_REAL_AUTH,
} from "@/api/auth";
import type { AuthUser } from "@/api/auth";
import { queryClient } from "@/lib/query-client";

// ARCHITECT: ключ persist вынесен константой: его читает и межвкладочная синхронизация
// (useAuthStorageSync), а строка в двух местах разошлась бы при первом же переименовании.
export const AUTH_STORAGE_KEY = "blobus-auth";
const SIGNED_OUT = "signed-out";
let sessionRevision = 0;

function notifyTabs(signedIn: boolean): void {
    if (!USE_REAL_AUTH) return;
    try {
        window.localStorage.setItem(AUTH_STORAGE_KEY, signedIn ? crypto.randomUUID() : SIGNED_OUT);
    } catch {
        // ARCHITECT: запрет localStorage в браузере не отменяет подтверждённый сервером вход.
    }
}

/** Фазы аутентификации: resolving — сессия ещё проверяется, дальше только authenticated | anonymous. */
export type AuthStatus = "resolving" | "authenticated" | "anonymous";

interface AuthState {
    user: AuthUser | null;
    /** true — гидрация не завершена: вместо формы и защищённых экранов показывается лоадер. */
    resolving: boolean;
    signIn: (email: string, password: string) => Promise<AuthUser>;
    signUp: (name: string, email: string, password: string) => Promise<AuthUser>;
    signInWithGoogle: () => Promise<AuthUser>;
    signOut: () => void;
    /** Отмечает завершение онбординга на сервере, затем ставит флаг в состоянии. */
    completeOnboarding: () => Promise<void>;
    /** Отмечает почту подтверждённой: статус живёт только здесь, профиль его не дублирует. */
    markEmailVerified: () => void;
}

// ARCHITECT: статус выводится из пары (resolving, user), а не хранится третьим полем: отдельный счётчик
// разошёлся бы при первой же записи мимо экшенов (тесты и синхронизация вкладок ставят user сами).
export function selectAuthStatus(state: AuthState): AuthStatus {
    if (state.resolving) return "resolving";

    return state.user === null ? "anonymous" : "authenticated";
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set, get) => ({
            user: null,
            // ARCHITECT: в мок-режиме гидратации нет — ответ приходит синхронно, поэтому фаза сразу разрешена.
            resolving: USE_REAL_AUTH,
            signIn: (email, password) => acceptLogin(signInRequest(email, password)),
            signUp: (name, email, password) => acceptLogin(signUpRequest(name, email, password)),
            signInWithGoogle: () => acceptLogin(signInWithGoogleRequest()),
            signOut: () => {
                // ARCHITECT: состояние чистится сразу, а серверный выход идёт фоном: экшены стора синхронные
                // (их так вызывают SidebarProfileCard и другие), и ждать сеть в обработчике клика нельзя.
                // Ошибку гасим — она уже залогирована в apiFetch, а интерфейс к этому моменту гость.
                void signOutRequest().catch(() => undefined);
                sessionRevision++;
                set({ user: null, resolving: false });
                notifyTabs(false);
            },
            completeOnboarding: async () => {
                const owner = get().user?.id;
                const revision = sessionRevision;
                await completeOnboardingRequest();
                if (revision !== sessionRevision || get().user?.id !== owner)
                    throw new Error("Session changed during setup");
                const user = get().user;
                if (!user || user.onboardingCompleted) return;
                set({ user: { ...user, onboardingCompleted: true } });
                notifyTabs(true);
            },
            // ARCHITECT: пустой патч, когда пользователя нет: гость, открывший ссылку из письма, не
            // должен получить аккаунт — подтверждение применимо только к существующей сессии.
            markEmailVerified: () =>
                set((state) =>
                    state.user === null ? {} : { user: { ...state.user, emailVerified: true } }
                ),
        }),
        {
            name: AUTH_STORAGE_KEY,
            // ARCHITECT: в реальном режиме сохранённая сессия не читается: источник правды — серверная
            // HttpOnly-кука, а мок-пользователь из localStorage входом не считается (иначе лендинг показывал
            // бы «Алекса» без сессии).
            skipHydration: USE_REAL_AUTH,
            ...(USE_REAL_AUTH && {
                storage: {
                    getItem: () => null,
                    setItem: () => undefined,
                    removeItem: () => undefined,
                },
            }),
            // ARCHITECT: в хранилище уходит только user: resolving описывает текущую загрузку страницы,
            // и восстановленный из localStorage лоадер пережил бы перезагрузку.
            partialize: (state) => ({ user: state.user }),
        }
    )
);

async function acceptLogin(request: Promise<AuthUser>): Promise<AuthUser> {
    const revision = ++sessionRevision;
    try {
        const user = await request;
        if (revision === sessionRevision) {
            useAuthStore.setState({ user, resolving: false });
            notifyTabs(true);
        }
        return user;
    } finally {
        if (revision === sessionRevision && useAuthStore.getState().resolving) {
            useAuthStore.setState({ resolving: false });
        }
    }
}

useAuthStore.subscribe(({ user }, previous) => {
    if (previous.user && previous.user.id !== user?.id) {
        queryClient.removeQueries({ queryKey: ["profile", previous.user.id] });
        queryClient.removeQueries({ queryKey: ["progress", previous.user.id] });
    }
});

// ARCHITECT: один снимок сессии и профиля публикуется до первого рендера чипа.
// Результат старой проверки после выхода или смены аккаунта отбрасываем целиком.
async function restoreSession(checkRedirect: boolean): Promise<void> {
    const revision = ++sessionRevision;
    try {
        const oauthUser = checkRedirect ? await handleOAuthRedirect() : null;
        if (revision !== sessionRevision) return;
        const session = oauthUser
            ? { user: oauthUser }
            : window.location.pathname === "/"
              ? await fetchLandingSession()
              : { user: await fetchCurrentUser() };
        if (revision !== sessionRevision) return;
        const { user } = session;
        if (user && "profile" in session && session.profile) {
            queryClient.setQueryData(["profile", user.id], session.profile);
        }
        useAuthStore.setState({ user, resolving: false });
        if (oauthUser) notifyTabs(true);
    } catch {
        if (revision === sessionRevision) useAuthStore.setState({ user: null, resolving: false });
    }
}

export function syncAuthStorage(value: string | null): void {
    if (!USE_REAL_AUTH) {
        void useAuthStore.persist.rehydrate();
        return;
    }
    sessionRevision++;
    const resolving = value !== null && value !== SIGNED_OUT;
    useAuthStore.setState({ user: null, resolving });
    if (resolving) void restoreSession(false);
}

if (USE_REAL_AUTH) void restoreSession(true);
