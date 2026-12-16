import { verifyAccessToken } from "../../auth.ts";
import type { SupabaseEnv } from "../../supabase.ts";
import type { sessions } from "./sessions.ts";

// Construct once per authenticated request. No client-controlled owner, budget or debit.
export async function authorizedLessons<A extends boolean>(
    env: SupabaseEnv,
    accessToken: string,
    service: ReturnType<typeof sessions<A>>,
    budget: { requests: number; reserve: number }
) {
    const { userId: owner } = await verifyAccessToken(env, accessToken);
    return {
        create: () => service.create(owner, budget.requests, budget.reserve),
        restore: (session: string) => service.restore({ owner, session }),
        submit: (session: string, input: unknown) => service.submit({ owner, session }, input),
    };
}
