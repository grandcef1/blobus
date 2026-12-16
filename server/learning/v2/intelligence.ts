import { Command, Result } from "./public.ts";
import { type State } from "./internal.ts";
import { planTurn, resolveTurn, decode } from "./engine.ts";
import { speaking } from "./speaking.ts";
import { request, Settings, version, type Options } from "./context.ts";
import { guard } from "./safety.ts";
import { measure, type Provider } from "./glm.ts";
import { createHash } from "node:crypto";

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
        retries: 0,
        requests: 0,
        bytes: 0,
        hash: "",
        latencyMs: 0,
    };
    const plan = planTurn(state, command),
        first = plan.next();
    if (first.done)
        return {
            ...first.value,
            metrics: { ...base, status: "local", ...measure(provider.id, null) },
        };
    const generation = request(first.value, state, o);
    const blocked = inspect(JSON.parse(generation.messages[1].content), (s) => guard(s, o.explain));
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
            metrics: { ...base, status: "input", ...measure(provider.id, null) },
        };
    const json = JSON.stringify(generation);
    const meta = {
        ...base,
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
        const proposal = decode(content, first.value, speaking());
        if (
            proposal &&
            (proposal.action !== "FINISH_LESSON" ||
                first.value.final ||
                /^(?:please )?(?:finish|stop the lesson|end the lesson|завершить урок|terminar la clase)[.!]?$/i.test(
                    command.kind === "answer" ? command.text : ""
                ))
        ) {
            if (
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
            )
                status = "output";
            else {
                raw = content;
                status = "ok";
            }
        }
    } catch {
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
    if (status !== "ok" && next.state.phase !== "Closed") {
        const speech =
            status === "output"
                ? "Let's keep this lesson respectful. Shall we change topics?"
                : "I couldn't process that. Please try again.";
        next.result.speech = speech;
        if (command.kind !== "help") next.state.previousSpeech = speech;
    }
    return {
        ...next,
        metrics: { ...meta, ...meter, status, latencyMs: performance.now() - start },
    };
}
