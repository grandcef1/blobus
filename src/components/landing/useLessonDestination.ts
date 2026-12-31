import { useEffect } from "react";
import { ApiError } from "@/api/client";
import { useQuery } from "@tanstack/react-query";
import { selectAuthStatus, useAuthStore } from "@/store/auth";
import { APP_HOME_PATH } from "@/components/layout/navigation";
import { USE_MOCKS } from "@/lib/env";

export function useLessonDestination() {
    const user = useAuthStore((s) => s.user);
    const status = useAuthStore(selectAuthStatus);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const ready = status === "authenticated" && user?.onboardingCompleted !== false;
    const progress = useQuery({
        queryKey: ["progress", USE_MOCKS ? "mock" : user?.id, timeZone],
        queryFn: async () => (await import("@/api/progress")).fetchProgressDto(timeZone),
        enabled: ready && user?.emailVerified !== false,
        retry: false,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
    });
    const expired = progress.error instanceof ApiError && progress.error.statusCode === 401;
    useEffect(() => {
        // The public page remains available after expiry. Never sign out a newer session.
        if (expired && ready && useAuthStore.getState().user === user)
            useAuthStore.setState({ user: null });
    }, [expired, ready, user]);
    if (status === "resolving") return { kind: "pending" } as const;
    if (!user) return { kind: "guest" } as const;
    if (!ready) return { kind: "setup", path: "/onboarding?from=landing" } as const;
    if (user.emailVerified === false)
        return { kind: "verify", path: "/verify-email?sent=1" } as const;
    if (progress.isPending || progress.isFetching || expired) return { kind: "pending" } as const;
    if (progress.isError) return { kind: "overview", path: APP_HOME_PATH } as const;
    const resume = progress.data.study?.resume;
    if (resume?.status === "active")
        return { kind: "resume", path: "/app/chat/" + encodeURIComponent(resume.id) } as const;
    return { kind: "new" } as const;
}
