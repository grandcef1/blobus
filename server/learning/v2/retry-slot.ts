import type { State } from "./internal.ts";
// Retain the last accepted step and account for the failed provider call.
export function retrySlot(state: State, usage: State["usage"], reserved = 0): State {
    return {
        ...state,
        usage,
        requestLimit: Math.min(
            state.requestLimit ?? Number.MAX_SAFE_INTEGER,
            state.usage.requests + state.remaining + state.finalReserve + reserved
        ),
    };
}
