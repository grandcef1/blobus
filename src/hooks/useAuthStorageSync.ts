// ARCHITECT: zustand persist не синхронизирует вкладки: выход в одной оставлял другую «залогиненной»,
// а отзыв согласия не гасил аналитику в соседних — это дыра в поведении, а не косметика.
// ARCHITECT: реальные данные сессии не берутся из события storage: новое состояние
// подтверждает сервер. В мок-режиме сохраняется гидратация из persist.
// ARCHITECT: после rehydrate ничего дополнительно не делается — ProtectedRoute сам отредиректит
// гостя, а Observability гаснет по подписке на consent-store и снимает сторонние скрипты.

import { useEffect } from "react";
import { AUTH_STORAGE_KEY, syncAuthStorage } from "@/store/auth";
import { CONSENT_STORAGE_KEY, useConsentStore } from "@/store/consent";

// Subscribe before loading the language bundle, so an account switch while it
// downloads invalidates the first profile response before the header can render.
function onAuthChange(event: StorageEvent): void {
    if (event.key === AUTH_STORAGE_KEY || event.key === null) syncAuthStorage(event.newValue);
}

export function listenToAuthStorage(): () => void {
    window.addEventListener("storage", onAuthChange);
    return () => window.removeEventListener("storage", onAuthChange);
}

export function useAuthStorageSync(): void {
    useEffect(() => {
        const unsubscribe = listenToAuthStorage();
        const handleStorage = (event: StorageEvent): void => {
            // ARCHITECT: event.key === null — это localStorage.clear(): чужое хранилище опустело,
            // и оба стора обязаны вернуться к исходному состоянию.
            if (event.key === CONSENT_STORAGE_KEY || event.key === null) {
                void useConsentStore.persist.rehydrate();
            }
        };

        window.addEventListener("storage", handleStorage);

        return () => {
            unsubscribe();
            window.removeEventListener("storage", handleStorage);
        };
    }, []);
}
