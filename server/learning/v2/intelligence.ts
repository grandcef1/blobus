import { coach, remember, restricted, questionKey, helpType } from "./coaching.ts";
import { ZodError } from "zod";
import { Command, Result } from "./public.ts";
import { type State, type Proposal } from "./internal.ts";
import { planTurn, resolveTurn, decode } from "./engine.ts";
import { speaking } from "./speaking.ts";
import { request, Settings, version, type Options } from "./context.ts";
import { guard } from "./safety.ts";
import { measure, type Provider } from "./glm.ts";
import { createHash } from "node:crypto";
type Diagnostic = {
    category: string;
    path: string;
    expected: string;
    reason: string;
    character?: string;
};
function failure(
    category: string,
    reason: string,
    path = "response",
    expected = "Proposal v2"
): Diagnostic {
    return { category, path, expected, reason };
}
function diagnose(e: unknown, content: string): Diagnostic {
    if (e instanceof SyntaxError) return failure("json", "malformed");
    if (!(e instanceof ZodError)) return failure("schema", "invalid");
    const i = e.issues[0];
    const path = i.path
        .map((x) =>
            typeof x === "number" ||
            /^(assessment|speech|feedback|action|verdict|rubric|boards|quote|text|kind|hint|suggestion|v)$/.test(
                String(x)
            )
                ? x
                : "field"
        )
        .join(".");
    if (i.code === "custom")
        return failure("schema", "prose safety predicate", path, "plain prose");
    if (i.code === "invalid_format") {
        const field = i.path.reduce<unknown>(
            (x, k) => (x && typeof x === "object" ? Reflect.get(x, k) : undefined),
            JSON.parse(content)
        );
        if (typeof field === "string") {
            const kind = /[\r\n]/.test(field)
                ? "line-break"
                : /[\t]/.test(field)
                  ? "tab"
                  : /[=]/.test(field)
                    ? "equals"
                    : field.includes("/")
                      ? "slash"
                      : /[*_]/.test(field)
                        ? "markup"
                        : /\p{So}/u.test(field)
                          ? "symbol"
                          : /\p{Sc}/u.test(field)
                            ? "currency"
                            : "other";
            return {
                ...failure("schema", i.code, path, "plain prose"),
                character: kind,
            } as Diagnostic;
        }
    }
    return failure(
        path === "action" ? "action" : "schema",
        i.code,
        path || "root",
        "expected" in i
            ? String(i.expected)
            : i.code === "invalid_format"
              ? "plain prose"
              : i.code === "unrecognized_keys"
                ? "strict object"
                : "declared field"
    );
}
function discard(state: State) {
    if (state.phase === "Closed") {
        delete state.memory;
        state.topic = null;
        state.last = null;
        state.previousSpeech = "Lesson complete.";
    }
}

function inspect(value: unknown, check: (text: string) => string | null): string | null {
    if (typeof value === "string") return check(value);
    if (value && typeof value === "object")
        for (const item of Object.values(value)) {
            const issue = inspect(item, check);
            if (issue) return issue;
        }
    return null;
}
// Isolated single turn. No database, auth or billing capability.
export async function tutor(
    state: State,
    input: unknown,
    options: Options,
    provider: Provider,
    signal?: AbortSignal,
    timeoutMs = 30000
) {
    const command = Command.parse(input),
        o = Settings.parse(options);
    const base = {
        model: provider.id,
        version,
        diagnostic: null as Diagnostic | null,
        intent: "Finish" as string,
        retries: 0,
        requests: 0,
        bytes: 0,
        hash: "",
        latencyMs: 0,
    };
    // A natural-language help request cannot consume the reserved last answer.
    const assistance = helpType(command);
    const planned =
        command.kind === "answer" && assistance && state.remaining + state.finalReserve <= 1
            ? { kind: "help", v: 2, request: assistance === "translate" ? "translate" : "explain" }
            : command;
    const plan = planTurn(structuredClone(state), planned),
        first = plan.next();
    if (first.done) {
        discard(first.value.state);
        return {
            ...first.value,
            metrics: { ...base, status: "local", ...measure(provider.id, null) },
        };
    }
    const h = coach(first.value, state, o.level);
    const generation = request(first.value, state, o, h);
    let inspected = "";
    let accepted: Proposal | null = null;
    let diagnostic: Diagnostic | null = null;

    const checkData = JSON.parse(generation.messages[1].content);
    // Exclusions were validated as negative requests, not as prompts to discuss a topic.
    checkData.memory.avoid = h.memory.avoid.map((t) => "Please avoid " + t + ".");
    const blocked = inspect(checkData, (s) => guard(s, o.explain));
    if (blocked)
        return {
            state,
            result: Result.parse({
                v: 2,
                phase: state.phase,
                mode: "speaking",
                speech: blocked,
                feedback: null,
                stage: { v: 2, boards: [] },
            }),
            metrics: {
                ...base,
                intent: h.intent,
                diagnostic: failure("safety", "input"),
                status: "input",
                ...measure(provider.id, null),
            },
        };
    const json = JSON.stringify(generation);
    const meta = {
        ...base,
        intent: h.intent,
        bytes: Buffer.byteLength(json),
        hash: createHash("sha256").update(json).digest("hex"),
    };
    const start = performance.now();
    const deadline = AbortSignal.timeout(timeoutMs);
    const cancel = signal ? AbortSignal.any([signal, deadline]) : deadline;
    let status = "transport",
        raw = "",
        meter = measure(provider.id, null);
    let stop: () => void = () => {};
    try {
        cancel.throwIfAborted();
        const aborted = new Promise<never>((_, reject) => {
            stop = () => reject(Error("abort"));
            cancel.addEventListener("abort", stop, { once: true });
        });
        meta.requests = 1;
        const response = await Promise.race([provider.generate(generation, cancel), aborted]);
        cancel.throwIfAborted();
        if (performance.now() - start >= timeoutMs) throw Error("late");
        meter = measure(provider.id, response.usage);
        status = "format";
        const content = response.raw;
        inspected = content;
        diagnostic = failure("action", "phase or incompatible action, board or assessment");
        if (typeof content !== "string" || content.length > 8192)
            diagnostic = failure("schema", "size or type", "response", "string <=8192");
        const proposal = decode(content, first.value, speaking());
        const a = proposal?.assessment;
        const unsupported =
            (h.help && !first.value.final && a && a.verdict !== "unclear") ||
            (a?.rubric?.independent === "yes" && Boolean(h.help)) ||
            (a?.rubric?.grammarCorrect === "yes" &&
                a.verdict === "blocking" &&
                a.rubric.understandable === "yes" &&
                a.rubric.vocabularyCorrect === "yes");
        if (unsupported)
            diagnostic = failure(
                "evidence",
                "inconsistent or assisted",
                "assessment",
                "supported evidence"
            );
        else if (
            proposal &&
            (proposal.action !== "FINISH_LESSON" ||
                first.value.final ||
                (h.intent === "Reflect" &&
                    state.evidence.length > 0 &&
                    proposal.assessment?.verdict === "relevant" &&
                    proposal.assessment.rubric?.independent === "yes") ||
                /^(?:please )?(?:finish|stop the lesson|end the lesson|завершить урок|terminar la clase)[.!]?$/i.test(
                    command.kind === "answer" ? command.text : ""
                ))
        ) {
            if (
                inspect([proposal.speech, proposal.assessment?.feedback, proposal.boards], (s) =>
                    restricted(h.memory, s) &&
                    !(
                        command.kind === "answer" &&
                        /what .{0,32}(?:avoid|not discuss)|какую тему|qué tema/iu.test(
                            command.text
                        ) &&
                        !s.includes("?") &&
                        h.memory.avoid.some((t) =>
                            s.toLowerCase().endsWith("avoid " + t.toLowerCase() + ".")
                        )
                    )
                        ? "boundary"
                        : null
                ) ||
                inspect(proposal.speech, (s) => guard(s, o.explain, true)) ||
                inspect(
                    proposal.boards.map((board) =>
                        Object.entries(board)
                            .filter(([k]) => k !== "kind")
                            .map(([, v]) => v)
                    ),
                    (s) => guard(s, o.explain, true)
                ) ||
                inspect(proposal.assessment?.feedback, (s) => guard(s, o.explain, true))
            ) {
                status = "output";
                diagnostic = failure("safety", "output");
            } else {
                if (
                    first.value.final &&
                    (proposal.assessment?.verdict === "unclear" ||
                        /[?？]/u.test(proposal.assessment?.feedback ?? ""))
                )
                    diagnostic = failure("action", "incomplete final feedback");
                else {
                    accepted = proposal;
                    diagnostic = null;
                    raw = content;
                    status = "ok";
                }
            }
        }
    } catch (e) {
        if (status === "format") diagnostic = diagnose(e, inspected);
        if (cancel.aborted || performance.now() - start >= timeoutMs)
            status = signal?.aborted ? "cancelled" : "timeout";
    } finally {
        cancel.removeEventListener("abort", stop);
    }
    const next = resolveTurn(plan, {
        raw,
        meter: {
            inputTokens: meter.inputTokens,
            outputTokens: meter.outputTokens,
            estimatedUsd: meter.estimatedUsd,
        },
    });

    let repeated = false;
    if (accepted) {
        const key = questionKey(accepted.speech);
        repeated = !!key && h.memory.questions.includes(key);
        next.state.memory = remember(h, state, accepted);
        if (h.topic) next.state.topic = h.topic;
        if (h.help && next.state.phase !== "Closed") {
            if (state.last) next.state.last = state.last;
            if (h.help === "translate") next.state.previousSpeech = state.previousSpeech;
        }
        discard(next.state);
    } else {
        // Attempts remain metered. No new evidence, quota decrement or automatic second call.
        diagnostic ??= failure("transport", status);
        const speech =
            status === "output"
                ? "Let's keep this lesson safe. Choose another example."
                : "I couldn't process that. You can try again or finish.";
        next.result = Result.parse({
            v: 2,
            phase: state.phase,
            mode: "speaking",
            speech,
            feedback:
                command.kind === "answer"
                    ? {
                          answerId: first.value.answerId,
                          checked: false,
                          text: "I couldn't check that answer.",
                      }
                    : null,
            stage: { v: 2, boards: [] },
        });
        next.state = { ...state, usage: meta.requests ? next.state.usage : state.usage };
        if (h.memory.avoid.length > (state.memory?.avoid.length ?? 0)) next.state.memory = h.memory;
        next.accepted = false;
    }
    return {
        ...next,
        ...(!accepted ? { retryInput: command } : {}),
        metrics: {
            ...meta,
            ...meter,
            status,
            diagnostic,
            repeated,
            latencyMs: performance.now() - start,
        },
    };
}
