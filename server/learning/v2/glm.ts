import { z } from "zod";
import {
    DEFAULT_MODEL_FALLBACK,
    DEFAULT_MODEL_PRIMARY,
    resolveModelConfig,
    providerOrderFor,
    OPENROUTER_URL,
    estimateCostUsd,
} from "../../ai/openrouter.ts";
import type { Generation } from "./context.ts";

export type Provider = {
    id: string;
    generate: (input: Generation, signal: AbortSignal) => Promise<{ raw: string; usage?: unknown }>;
};
const count = z.int().nonnegative().nullish();
const Usage = z.object({
    prompt_tokens: count,
    completion_tokens: count,
    cost: z.number().nonnegative().nullish(),
    completion_tokens_details: z.object({ reasoning_tokens: count }).nullish(),
    prompt_tokens_details: z.object({ cached_tokens: count, cache_write_tokens: count }).nullish(),
});
export function measure(id: string, usage: unknown) {
    const u = Usage.safeParse(usage).data;
    const inputTokens = u?.prompt_tokens ?? null,
        outputTokens = u?.completion_tokens ?? null;
    const reasoning = u?.completion_tokens_details?.reasoning_tokens ?? null,
        cached = u?.prompt_tokens_details?.cached_tokens ?? null,
        cacheWrite = u?.prompt_tokens_details?.cache_write_tokens ?? null;
    const estimate =
        id === DEFAULT_MODEL_PRIMARY &&
        inputTokens !== null &&
        outputTokens !== null &&
        !cached &&
        !cacheWrite
            ? estimateCostUsd(DEFAULT_MODEL_PRIMARY, {
                  promptTokens: inputTokens,
                  completionTokens: outputTokens,
              })
            : null;
    return {
        inputTokens,
        outputTokens,
        reasoning,
        cached,
        cacheWrite,
        billedUsd: u?.cost ?? null,
        estimatedUsd: u?.cost ?? estimate,
    };
}
export function glm(
    key: string,
    transport: typeof fetch,
    primary: string = DEFAULT_MODEL_PRIMARY
): Provider {
    const { primary: id } = resolveModelConfig(primary, DEFAULT_MODEL_FALLBACK);
    if (!key.trim() || id !== DEFAULT_MODEL_PRIMARY) throw Error("MODEL_CONFIG");
    return {
        id,
        async generate(input, signal) {
            const res = await transport(OPENROUTER_URL, {
                method: "POST",
                signal,
                headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...input,
                    model: id,
                    stream: false,
                    reasoning: { enabled: false },
                    provider: { order: providerOrderFor(id), allow_fallbacks: false },
                    response_format: { type: "json_object" },
                }),
            });
            if (!res.ok || !res.body) throw Error("HTTP");
            const reader = res.body.getReader(),
                decoder = new TextDecoder("utf-8", { fatal: true });
            let text = "",
                size = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.length;
                if (size > 65536) {
                    await reader.cancel();
                    throw Error("SIZE");
                }
                text += decoder.decode(value, { stream: true });
            }
            const body = JSON.parse(text + decoder.decode());
            const choice = body.choices?.[0];
            return {
                raw:
                    choice?.finish_reason === "stop" && typeof choice.message?.content === "string"
                        ? choice.message.content
                        : "",
                usage: body.usage,
            };
        },
    };
}
