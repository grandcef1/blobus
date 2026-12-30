import { z } from "zod";
import { DEFAULT_MODEL_PRIMARY, OPENROUTER_URL } from "../../ai/openrouter.ts";
import { Rubric } from "./internal.ts";
import type { PracticeTransport } from "./practice-lesson.ts";

type Turn = Parameters<PracticeTransport["generate"]>[0];

// Keep upstream payloads, headers and exception messages out of route logs.
export class PracticeFailure extends Error {
    readonly stage;
    readonly status;
    constructor(
        stage:
            | "upstream"
            | "envelope"
            | "usage"
            | "cost"
            | "provider"
            | "completion"
            | "limit"
            | "configuration",
        status?: number
    ) {
        super("PRACTICE_UNAVAILABLE");
        this.stage = stage;
        this.status = status;
    }
}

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
              ? { ...text, pattern: "^[^?\\r\\n\\t]+$" }
              : prompt.study.next === null
                ? text
                : { ...text, pattern: "^[^?\\r\\n\\t]+[?]$" };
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
                    ? { ...text, pattern: "^[^?\\r\\n\\t]+$" }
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
                          ? { ...text, pattern: "^[^?\\r\\n\\t]+[?]$" }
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
    if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new PracticeFailure("upstream", res.status);
    }
    if (!res.body) throw new PracticeFailure("envelope");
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
            throw new PracticeFailure("limit");
        }
        body += decoder.decode(value, { stream: true });
    }
    try {
        return JSON.parse(body + decoder.decode());
    } catch {
        throw new PracticeFailure("envelope");
    }
}

// JSON Schema permits line breaks between a greeting and a question. The
// classroom accepts only single-line prose. Fold whitespace at the transport
// boundary, before the same strict shape, safety and evidence checks as usual.
// Never extract JSON from surrounding prose or remove unknown fields.
function singleLineContent(raw: string): string {
    if (raw.length > 8192) return raw;
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return raw;
    }
    const line = (value: string) =>
        /(?:^|[\r\n\t\u00a0\u202f])\s*(?:system|assistant|developer)\s*:/iu.test(value)
            ? value
            : value.replace(/[\r\n\t\u00a0\u202f]/gu, " ");
    if (typeof data?.speech !== "string") return raw;
    data.speech = line(data.speech);
    if (typeof data.assessment?.feedback === "string")
        data.assessment.feedback = line(data.assessment.feedback);
    return JSON.stringify(data);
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
                throw new PracticeFailure("configuration");
            // ARCHITECT: Explanations clarify the task. Scaffolding supplies a cue
            // for the pending answer, without completing the task for the learner.
            const guidance =
                request.study && request.command.kind === "help" && !request.study.query
                    ? request.command.request === "explain"
                        ? " Explain what the last question is asking and why, without suggesting an answer."
                        : request.command.request === "scaffold"
                          ? " Give one concrete cue for forming the reply. Do not write it for the learner."
                          : ""
                    : "";
            const body = JSON.stringify({
                ...generation,
                messages: generation.messages.map((line) =>
                    line.role === "system" && guidance
                        ? { ...line, content: line.content + guidance }
                        : line
                ),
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
            if (Buffer.byteLength(body) > 32768) throw new PracticeFailure("limit");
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
            const usage = z.object({ usage: usageSchema }).safeParse(raw).data?.usage;
            if (!usage) throw new PracticeFailure("usage");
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
                throw new PracticeFailure("cost");
            }
            const parsed = response.safeParse(raw);
            if (!parsed.success) {
                throw new PracticeFailure(
                    parsed.error.issues.some(
                        (i) => i.path[0] === "provider" || i.path[0] === "model"
                    )
                        ? "provider"
                        : "completion"
                );
            }
            const result = parsed.data;
            return {
                raw: singleLineContent(result.choices[0].message.content),
                meter: { inputTokens, outputTokens, estimatedUsd },
            };
        },
    };
}
