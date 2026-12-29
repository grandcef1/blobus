import { z } from "zod";
import { DEFAULT_MODEL_PRIMARY, OPENROUTER_URL } from "../../ai/openrouter.ts";
import { Rubric } from "./internal.ts";
import type { PracticeTransport } from "./practice-lesson.ts";

type Turn = Parameters<PracticeTransport["generate"]>[0];

// Restrict each response to the fields the lesson can consume. Assessment is
// independent of dialogue and is checked again by the engine before any credit.
export function responseSchema(
    prompt: Turn["request"],
    hint: Turn["prepared"]["hint"],
    explanationLanguage?: "ru" | "en" | "es"
) {
    const text = { type: "string" };
    const object = (properties: Record<string, unknown>) => ({
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
    });
    const kind = (...values: string[]) => ({ type: "string", enum: values });
    const { command, final } = prompt;
    const help = !!hint.help;
    const ungraded = help || hint.preferenceOnly || (command.kind === "answer" && !hint.practice);
    const dialogue = ["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE"];
    const unclear = object({ verdict: kind("unclear") });
    const assessed = {
        verdict: kind("relevant", "minor", "blocking", "irrelevant"),
        feedback: text,
    };
    const rubric = object(
        Object.fromEntries(Object.keys(Rubric.shape).map((k) => [k, kind("yes", "no", "unknown")]))
    );
    // The full lesson resolves these decisions on each graded turn. If a
    // judgement is impossible, an unclear verdict keeps the pending task.
    const lessonRubric = object(
        Object.fromEntries(
            Object.keys(Rubric.shape).map((k) => [
                k,
                ["relevant", "independent", "understandable", "needsClarification"].includes(k)
                    ? kind("yes", "no")
                    : kind("yes", "no", "unknown"),
            ])
        )
    );
    if (prompt.study) {
        // Put evidence before the tutor's move so generation can condition
        // the next task or closing on its actual judgement. Only constrain
        // punctuation when the next move is known before that judgement.
        const russianHelp =
            explanationLanguage === "ru" &&
            prompt.study.assistance &&
            prompt.study.assistance !== "translate";
        const speech = prompt.study.assistance
            ? russianHelp
                ? { ...text, pattern: "^.*[А-Яа-яЁё][А-Яа-яЁё].*$" }
                : text
            : final
              ? { ...text, pattern: "^[^?]+$" }
              : prompt.study.next === null
                ? text
                : { ...text, pattern: "^[^?]+[?]$" };
        return object({
            v: { type: "integer", enum: [2] },
            action: final
                ? kind("FINISH_LESSON")
                : prompt.study.assistance
                  ? kind("EXPLAIN")
                  : prompt.study.next === null
                    ? kind("CONTINUE_DIALOGUE")
                    : kind(...dialogue),
            ...(command.kind === "answer"
                ? {
                      assessment:
                          prompt.study.assistance || ungraded
                              ? unclear
                              : {
                                    anyOf: [
                                        object({
                                            ...assessed,
                                            rubric: prompt.study.practice ? lessonRubric : rubric,
                                        }),
                                        unclear,
                                    ],
                                },
                  }
                : {}),
            speech,
            boards: { type: "array", maxItems: 0, items: text },
        });
    }
    if (prompt.goal.startsWith("FREE_PRACTICE_A2 ")) {
        const { intent, closing, recap, conversation, retry } = JSON.parse(
            prompt.goal.slice("FREE_PRACTICE_A2 ".length)
        );
        // Constrain the type of move, never generate a replacement reply.
        // On a verb repair the learner needs both a cue and another attempt.
        const speech =
            explanationLanguage === "ru" && command.kind === "help" && command.request === "explain"
                ? { ...text, pattern: "^[^?]*[А-Яа-яЁё][А-Яа-яЁё][^?]*$" }
                : recap
                  ? text
                  : closing
                    ? { ...text, pattern: "^[^?]+$" }
                    : intent === "notice"
                      ? {
                            ...text,
                            pattern:
                                "^(What|Which|How|Can|Could|Think|Check|Look|Try|Remember) [^?]*[Vv]erb[^?]*[?]$",
                        }
                      : conversation && retry
                        ? {
                              ...text,
                              pattern:
                                  "^(What|How|Why|When|Where|Who|Which|Can|Could|Do|Does|Is|Are|Did|Would) [^.!?]+[?]$",
                          }
                        : intent === "open" || conversation
                          ? { ...text, pattern: "^[^?]+[?]$" }
                          : text;
        return object({
            v: { type: "integer", enum: [2] },
            action: help
                ? kind("EXPLAIN")
                : closing && !recap
                  ? kind("CONTINUE_DIALOGUE")
                  : kind(...dialogue),
            ...(command.kind === "answer"
                ? {
                      assessment: ungraded
                          ? unclear
                          : {
                                anyOf: [
                                    object({
                                        ...assessed,
                                        ...(hint.mixed &&
                                        hint.practice &&
                                        hint.practice.length < 180 &&
                                        !/["“”«»]/.test(hint.practice)
                                            ? { feedback: kind('"' + hint.practice + '"') }
                                            : {}),
                                        rubric: conversation || closing ? lessonRubric : rubric,
                                    }),
                                    unclear,
                                ],
                            },
                  }
                : {}),
            speech,
            boards: { type: "array", maxItems: 0, items: text },
        });
    }
    throw Error("INVALID_PRACTICE_PROMPT");
}

const usageSchema = z.object({
    prompt_tokens: z.int().positive(),
    completion_tokens: z.int().nonnegative(),
    cost: z.number().nonnegative(),
    is_byok: z.literal(false),
});
const response = z.object({
    model: z.literal(DEFAULT_MODEL_PRIMARY),
    provider: z.literal("DeepInfra"),
    usage: usageSchema,
    choices: z
        .array(
            z.object({
                finish_reason: z.literal("stop"),
                message: z.object({ content: z.string().trim().min(1) }),
            })
        )
        .length(1),
});
async function envelope(res: Response): Promise<unknown> {
    if (!res.ok || !res.body) throw Error("PRACTICE_UNAVAILABLE");
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let body = "",
        size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 65536) {
            await reader.cancel();
            throw Error("PRACTICE_RESPONSE_LIMIT");
        }
        body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
}

export function classroomProvider(
    key: string,
    profile: NonNullable<PracticeTransport["profile"]>,
    signal: AbortSignal,
    account: (inputTokens: number, outputTokens: number) => Promise<void>,
    transport: typeof fetch = fetch
): PracticeTransport {
    return {
        live: true,
        profile,
        async generate({ request, prepared: { generation, hint, blocked } }) {
            if (!key.trim() || blocked || generation.max_tokens !== 600)
                throw Error("PRACTICE_UNAVAILABLE");
            const body = JSON.stringify({
                ...generation,
                model: DEFAULT_MODEL_PRIMARY,
                stream: false,
                reasoning: { enabled: false },
                provider: {
                    only: ["deepinfra/fp4"],
                    order: ["deepinfra/fp4"],
                    require_parameters: true,
                    allow_fallbacks: false,
                    zdr: true,
                    max_price: { prompt: 0.4, completion: 1.75, request: 0 },
                },
                response_format: {
                    type: "json_schema",
                    json_schema: {
                        name: "speaking_turn",
                        strict: true,
                        schema: responseSchema(request, hint, profile.explain),
                    },
                },
            });
            if (Buffer.byteLength(body) > 32768) throw Error("PRACTICE_REQUEST_LIMIT");
            const raw = await envelope(
                await transport(OPENROUTER_URL, {
                    method: "POST",
                    signal,
                    redirect: "error",
                    cache: "no-store",
                    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
                    body,
                })
            );
            // Account even when the answer subsequently fails its contract.
            const { usage } = z.object({ usage: usageSchema }).parse(raw);
            const {
                prompt_tokens: inputTokens,
                completion_tokens: outputTokens,
                cost: estimatedUsd,
            } = usage;
            await account(inputTokens, outputTokens);
            if (
                inputTokens > 32768 ||
                outputTokens > 600 ||
                Math.round(estimatedUsd * 1e9) > inputTokens * 400 + outputTokens * 1750
            ) {
                throw Error("PRACTICE_USAGE_LIMIT");
            }
            const result = response.parse(raw);
            return {
                raw: result.choices[0].message.content,
                meter: { inputTokens, outputTokens, estimatedUsd },
            };
        },
    };
}
