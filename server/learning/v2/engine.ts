import { Command, Result, type Phase } from "./public.ts";
import { Meter, Proposal, State, type Model, type Prompt, type Strategy } from "./internal.ts";
import { speaking } from "./speaking.ts";

export function setup(requests: number, finalReserve = 1): State {
    return State.parse({
        v: 2,
        mode: "speaking",
        phase: "Setup",
        topic: null,
        reason: null,
        remaining: requests,
        finalReserve,
        usage: { requests: 0, inputTokens: 0, outputTokens: 0, retries: 0, estimatedUsd: 0 },
        last: null,
        evidence: [],
        review: [],
        previousSpeech: "Choose a topic.",
        final: null,
    });
}
const edges: Record<Phase, readonly Phase[]> = {
    Setup: ["Active", "Closing"],
    Active: ["Active", "Closing"],
    Closing: ["Feedback"],
    Feedback: ["Summary"],
    Summary: ["Closed"],
    Closed: [],
};
export function transition(state: State, to: Phase): State {
    if (!edges[state.phase].includes(to)) throw new Error("INVALID_TRANSITION");
    return { ...state, phase: to };
}

export function decode(raw: string, p: Prompt, strategy: Strategy): Proposal | null {
    if (typeof raw !== "string" || raw.length > 8192) return null;
    const x = Proposal.parse(JSON.parse(raw));
    if (!strategy.allow(p.command).includes(x.action)) return null;
    const [a, b] = x.boards;
    if (b && !(a.kind === "CorrectionBoard" && b.kind === "RetryBoard")) return null;
    if (
        x.boards.some(
            (board) =>
                board.kind === "RetryBoard" &&
                (p.command.kind !== "answer" ||
                    board.taskId !== p.answerId ||
                    p.final ||
                    x.action === "FINISH_LESSON")
        )
    )
        return null;
    if (p.command.kind !== "answer")
        return !x.assessment &&
            (!a || a.kind === "ExplanationBoard" || a.kind === "ComparisonBoard")
            ? x
            : null;
    const assessment = x.assessment;
    if (!assessment) return null;
    if (assessment.verdict === "unclear")
        return !assessment.feedback &&
            !assessment.rubric &&
            (!a || (a.kind === "ExplanationBoard" && x.action === "EXPLAIN")) &&
            x.action !== "FINISH_LESSON"
            ? x
            : null;
    if (!assessment.feedback) return null;
    if (
        a?.kind === "CorrectionBoard" &&
        (!(assessment.verdict === "minor" || assessment.verdict === "blocking") ||
            !p.command.text.includes(a.quote) ||
            a.quote === a.suggestion)
    )
        return null;
    if (x.boards.some((board) => board.kind === "RetryBoard") && assessment.verdict === "relevant")
        return null;
    if (a?.kind === "ExplanationBoard" && x.action !== "EXPLAIN") return null;
    return x;
}

type Step = { accepted?: boolean; state: State; result: Result };
function close(s: State, reason: NonNullable<State["reason"]>): Step {
    const ending = { ...s, reason };
    const closing = s.phase === "Closing" ? ending : transition(ending, "Closing");
    const feedback = transition(closing, "Feedback");
    const summary = transition(feedback, "Summary");
    const result = Result.parse({
        v: 2,
        mode: s.mode,
        phase: "Closed",
        speech: "Lesson complete.",
        feedback: feedback.last?.feedback ?? null,
        stage: {
            v: 2,
            boards: [
                {
                    kind: "LessonSummary",
                    reason,
                    review: s.review,
                    checkedAnswers: s.evidence.length,
                },
            ],
        },
    });
    return { state: transition({ ...summary, final: result }, "Closed"), result };
}

// Only a synchronous local adapter. No transport, persistence or automatic retries.
export function turn(
    s: State,
    input: unknown,
    model: Model,
    strategy: Strategy = speaking()
): Step {
    const plan = planTurn(s, input, strategy);
    const first = plan.next();
    if (first.done) return first.value;
    let response: ReturnType<Model> | null = null;
    try {
        response = model(structuredClone(first.value));
    } catch {
        // Provider failure is an unchecked answer.
    }
    return resolveTurn(plan, response);
}

export type Plan = Generator<Prompt, Step, ReturnType<Model> | null>;
export function resolveTurn(plan: Plan, response: ReturnType<Model> | null): Step {
    const next = plan.next(response);
    if (!next.done) throw new Error("MULTIPLE_REQUESTS");
    return next.value;
}

// Pause before the only external call so a repository can commit the intent first.
export function* planTurn(s: State, input: unknown, strategy: Strategy = speaking()): Plan {
    const command = Command.parse(input);
    if (s.mode !== strategy.mode) throw new Error("MODE_MISMATCH");
    if (s.phase === "Closed") {
        if (command.kind === "finish" && s.final) return { state: s, result: s.final };
        throw new Error("LESSON_CLOSED");
    }
    if (s.phase !== "Active" && s.phase !== "Setup" && s.phase !== "Closing")
        throw new Error("TRANSITION_IN_PROGRESS");
    if (command.kind === "finish") return close(s, "student");
    const topic = command.kind === "topic" ? command.topic : s.topic;
    if (!topic) throw new Error("TOPIC_REQUIRED");
    const answerId = (s.last?.id ?? 0) + 1;
    const reserve = s.remaining === 0;
    if (
        (reserve && s.phase === "Closing" && command.kind !== "answer") ||
        (command.kind === "help" && s.remaining + s.finalReserve <= 1)
    ) {
        return {
            state: s,
            result: Result.parse({
                v: 2,
                mode: s.mode,
                phase: s.phase,
                speech: "You can answer the last question or finish now.",
                feedback: null,
                stage: { v: 2, boards: [{ kind: "ExplanationBoard", text: s.previousSpeech }] },
            }),
        };
    }
    if (reserve && (!s.finalReserve || command.kind !== "answer")) return close(s, "limit");
    const remaining = Math.max(0, s.remaining - 1);
    const finalReserve = s.finalReserve - Number(reserve);
    const final = remaining === 0 && finalReserve === 0;
    const prompt = {
        goal: strategy.goal,
        topic,
        command,
        answerId,
        previousSpeech: s.previousSpeech,
        final,
    };
    let proposal: Proposal | null = null;
    const usage = { ...s.usage, requests: s.usage.requests + 1 };
    try {
        const response = yield prompt;
        if (!response) throw new Error("NO_RESPONSE");
        const meter = Meter.parse(response.meter);
        usage.inputTokens =
            usage.inputTokens === null || meter.inputTokens === null
                ? null
                : usage.inputTokens + meter.inputTokens;
        usage.outputTokens =
            usage.outputTokens === null || meter.outputTokens === null
                ? null
                : usage.outputTokens + meter.outputTokens;
        usage.estimatedUsd =
            usage.estimatedUsd === null || meter.estimatedUsd === null
                ? null
                : usage.estimatedUsd + meter.estimatedUsd;
        try {
            proposal = decode(response.raw, prompt, strategy);
        } catch {
            proposal = null;
        }
    } catch {
        usage.inputTokens = null;
        usage.outputTokens = null;
        usage.estimatedUsd = null;
    }
    const assessment = proposal?.assessment;
    const verdict = assessment?.verdict;
    const feedback = {
        answerId,
        checked: Boolean(assessment?.feedback),
        text:
            assessment?.feedback ??
            (verdict === "unclear" ? "No assessment yet." : "I couldn't check that answer."),
    };
    const presented = proposal
        ? strategy.present(proposal, s.review, command)
        : { boards: [], review: s.review };
    const speech =
        proposal?.speech ??
        (command.kind === "answer" ? "Could you clarify that?" : "Please try again.");
    const updated: State = {
        ...s,
        topic,
        remaining,
        finalReserve,
        usage,
        previousSpeech: command.kind === "help" ? s.previousSpeech : speech,
        last: command.kind === "answer" ? { id: answerId, text: command.text, feedback } : s.last,
        review: presented.review,
        evidence:
            verdict && verdict !== "unclear"
                ? [
                      ...s.evidence,
                      {
                          answerId,
                          skill: "communicate" as const,
                          verdict,
                          ...(assessment?.rubric ? { rubric: assessment.rubric } : {}),
                      },
                  ]
                : s.evidence,
    };
    const accepted = !!proposal;
    if (s.phase === "Closing") return { ...close(updated, "limit"), accepted };
    const active = transition(updated, "Active");
    const state = remaining === 0 && finalReserve === 1 ? transition(active, "Closing") : active;
    if (final) return { ...close(state, "limit"), accepted };
    if (proposal?.action === "FINISH_LESSON") return { ...close(state, "natural"), accepted };
    const result = Result.parse({
        v: 2,
        mode: s.mode,
        phase: state.phase,
        speech,
        feedback: command.kind === "answer" && !assessment ? feedback : null,
        stage: { v: 2, boards: presented.boards },
    });
    return { state, result, accepted };
}
