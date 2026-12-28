import { clarifyInput } from "./dialogue.ts";
import { observe } from "./evidence.ts";
import { validate } from "./validation.ts";
import { finalContribution, isExit, learningPart, repeatsQuestion } from "./intents.ts";
import { checkTeaching } from "./situation.ts";
import { coach, remember, restrictions, helpType } from "./coaching.ts";
import { guard } from "./safety.ts";
import { TurnCommand, Result, type Phase } from "./public.ts";
import { Meter, type Proposal, State, type Model, type Prompt, type Strategy } from "./internal.ts";
import type { CourseInput } from "./public.ts";
import { courseFor, newStudy, strategyFor } from "./practice-modes.ts";

export function setup(
    requests: number,
    finalReserve = 1,
    selection: CourseInput = "speaking"
): State {
    const course = courseFor(selection);
    const strategy = strategyFor(course.mode);
    return State.parse({
        v: 2,
        mode: course.mode,
        ...(course.mode === "speaking" ? {} : { study: newStudy(course) }),
        phase: "Setup",
        topic: null,
        reason: null,
        remaining: requests,
        requestLimit: requests + finalReserve,
        finalReserve,
        usage: { requests: 0, inputTokens: 0, outputTokens: 0, retries: 0, estimatedUsd: 0 },
        last: null,
        evidence: [],
        review: [],
        previousSpeech: strategy.opening ?? "Choose a topic.",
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

type Step = {
    blocked?: boolean;
    accepted?: boolean;
    preferenceOnly?: boolean;
    resetTopic?: boolean;
    state: State;
    result: Result;
};
function close(s: State, reason: NonNullable<State["reason"]>, speech = "Lesson complete."): Step {
    const ending = { ...s, reason };
    const closing = s.phase === "Closing" ? ending : transition(ending, "Closing");
    const feedback = transition(closing, "Feedback");
    const summary = transition(feedback, "Summary");
    const result = Result.parse({
        v: 2,
        mode: s.mode,
        phase: "Closed",
        speech,
        feedback: feedback.last?.feedback ?? null,
        stage: {
            v: 2,
            boards: [
                {
                    kind: "LessonSummary",
                    ...(s.study ? { facts: strategyFor(s.mode).summary?.(s) } : {}),
                    reason,
                    review: s.review,
                    checkedAnswers: s.study
                        ? s.evidence.filter((e) =>
                              s.study?.samples.some((a) => a.answerId === e.answerId)
                          ).length
                        : s.evidence.length,
                    ...(!s.study ? { observations: s.observations } : {}),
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
    strategy: Strategy = strategyFor(s.mode),
    // Derived only from the active local exercise. Never read from a wire command.
    repair?: "assisted" | "selfCorrection"
): Step {
    const plan = planTurn(s, input, strategy, { scripted: true, repair });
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
export function* planTurn(
    s: State,
    input: unknown,
    strategy: Strategy = strategyFor(s.mode),
    options: {
        live?: boolean;
        rejected?: (error: unknown, raw: string) => void;
        checkTurn?: (proposal: Proposal, prompt: Prompt) => void;
        target?: string;
        goalFor?: (topic: string) => string;
        scripted?: boolean;
        showFinalReaction?: boolean;
        repair?:
            "assisted" | "selfCorrection" | ((proposal: Proposal) => "selfCorrection" | undefined);
        level?: string;
        locale?: "ru" | "en" | "es";
        helpText?: string;
        endAfterAnswer?: boolean;
    } = {}
): Plan {
    const original = TurnCommand.parse(input);
    const exit = isExit(original);
    const contribution =
        !exit && s.topic && original.kind === "answer"
            ? finalContribution(original.text)
            : undefined;
    const command = exit
        ? TurnCommand.parse({ v: 2, kind: "finish" })
        : contribution && original.kind === "answer"
          ? { ...original, text: contribution }
          : original;
    if (
        s.mode !== strategy.mode ||
        (s.study && s.study.course.mode !== s.mode) ||
        (!s.study && s.mode !== "speaking")
    )
        throw new Error("MODE_MISMATCH");
    if (s.phase === "Closed") {
        if (command.kind === "finish" && s.final) return { state: s, result: s.final };
        throw new Error("LESSON_CLOSED");
    }
    if (s.phase !== "Active" && s.phase !== "Setup" && s.phase !== "Closing")
        throw new Error("TRANSITION_IN_PROGRESS");
    if (command.kind === "finish") return close(s, "student");

    const text =
        command.kind === "answer" ? command.text : command.kind === "topic" ? command.topic : "";
    const local = (speech: string, blocked = false): Step => ({
        state: s,
        blocked,
        result: Result.parse({
            v: 2,
            mode: s.mode,
            phase: s.phase,
            speech,
            feedback: null,
            stage: { v: 2, boards: [] },
        }),
    });

    const locale =
        options.locale ??
        (/\p{Script=Cyrillic}/u.test(text)
            ? "ru"
            : /(?:[¿¡ñáíóú]|tengo miedo|en casa|en peligro|me (?:hacen|pegan|amenazan)|no me siento)/iu.test(
                    text
                )
              ? "es"
              : "en");
    const inspected = original.kind === "answer" ? original.text : text;
    const blocked = inspected && guard(inspected, locale, false, s.memory?.avoid);
    if (blocked) return local(blocked, true);
    // The isolated tutor may preserve a failed educational slot for manual retry.
    // Reconcile it with the original call limit before allowing any new dispatch.
    if (s.requestLimit !== undefined) {
        const left = s.requestLimit - s.usage.requests;
        if (left <= 0) return close({ ...s, remaining: 0, finalReserve: 0 }, "limit");
        if (s.remaining > left - s.finalReserve) s = { ...s, remaining: left - s.finalReserve };
    }
    const restricted = strategy.restrict?.(s, command);
    if (restricted) return local(restricted, true);
    if (repeatsQuestion(command)) {
        const denied = guard(s.previousSpeech, locale, true, s.memory?.avoid);
        return denied ? local(denied, true) : local(s.previousSpeech);
    }
    const assistance = helpType(command);
    const { practice, control } = learningPart(command);
    if (command.kind === "answer" && !assistance && !control) {
        const clarification = clarifyInput(text, s.previousSpeech, locale);
        if (clarification) return local(clarification);
    }
    if (control && !practice && control !== "topic" && s.remaining === 0)
        return local("You can answer the last question or finish now.");
    const preference = command.kind === "answer" && !assistance ? restrictions(s, text) : null;
    if (preference?.changed) s = { ...s, memory: preference.memory };
    if (assistance === "clarify")
        return local(
            locale === "ru"
                ? "Что ты хочешь уточнить?"
                : locale === "es"
                  ? "¿Qué quieres aclarar?"
                  : "What would you like to clarify?"
        );
    if (
        (preference?.preferenceOnly || (control === "topic" && !practice)) &&
        preference &&
        s.remaining + s.finalReserve <= 1
    ) {
        const speech = "Understood. We can change the subject or finish here.";
        return {
            ...local(speech),
            resetTopic: true,
            state: {
                ...s,
                memory: preference.memory,
                topic: preference.topic,
                previousSpeech: speech,
            },
        };
    }
    const topic = command.kind === "topic" ? command.topic : (preference?.topic ?? s.topic);
    if (!topic) throw new Error("TOPIC_REQUIRED");
    const answerId = (s.last?.id ?? (s.study ? s.evidence.at(-1)?.answerId : 0) ?? 0) + 1;
    const reserve = s.remaining === 0;
    if (
        (reserve && s.phase === "Closing" && command.kind !== "answer") ||
        (assistance && s.remaining + s.finalReserve <= 1)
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
    const requestedEnd = !!(
        (contribution || (s.study && options.endAfterAnswer)) &&
        command.kind === "answer" &&
        !assistance
    );
    const final = remaining === 0 && finalReserve === 0;
    const directive = strategy.plan?.(s, topic, command, options.helpText);
    const prompt: Prompt = {
        mode: s.mode,
        ...(directive ? { study: directive } : {}),
        goal: options.goalFor?.(topic) ?? strategy.goal,
        topic,
        command,
        answerId,
        previousSpeech:
            command.kind === "help" &&
            (assistance === "translate" || assistance === "explain" || assistance === "simplify")
                ? (options.target ?? s.previousSpeech)
                : s.previousSpeech,
        final: final || requestedEnd,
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
            proposal =
                validate(
                    response.raw,
                    prompt,
                    strategy,
                    s.memory?.avoid,
                    options.live,
                    !!s.assisted,
                    s.last?.text
                )?.proposal ?? null;
            if (options.live && proposal)
                checkTeaching(prompt, proposal.speech, options.locale ?? "ru");
            if (proposal) options.checkTurn?.(proposal, prompt);
            // Only the synchronous scripted adapter may simulate an early natural end.
            if (
                !prompt.final &&
                proposal?.action === "FINISH_LESSON" &&
                !(
                    options.scripted &&
                    !directive &&
                    proposal.assessment?.verdict === "relevant" &&
                    !assistance
                )
            )
                proposal = null;
            if (preference?.preferenceOnly && proposal?.assessment?.verdict !== "unclear")
                proposal = null;
        } catch (error) {
            proposal = null;
            options.rejected?.(error, response.raw);
        }
    } catch {
        usage.inputTokens = null;
        usage.outputTokens = null;
        usage.estimatedUsd = null;
    }

    const preferenceOnly = preference?.preferenceOnly === true;
    const learnerAnswer = !!practice && !preferenceOnly;
    const resetTopic = proposal
        ? command.kind === "topic" || !!preference?.switchTopic
        : !!preference?.changed;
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
        (preferenceOnly
            ? "Understood. What would you like to talk about instead?"
            : learnerAnswer
              ? "Could you clarify that?"
              : "Please try again.");
    const updated: State = {
        ...s,
        topic: proposal || (!s.topic && command.kind === "topic") ? topic : s.topic,
        remaining,
        finalReserve,
        usage,
        previousSpeech:
            resetTopic ||
            (proposal && (!assistance || assistance === "easier" || assistance === "harder"))
                ? speech
                : s.previousSpeech,
        last:
            (!options.live || proposal) &&
            command.kind === "answer" &&
            (learnerAnswer || (assistance === "simplify" && !s.last && proposal))
                ? { id: answerId, text: command.text, feedback }
                : s.last,
        review: presented.review,
    };
    if (proposal) {
        const hint = coach(prompt, s, options.level ?? "B1");
        if (command.kind === "topic") {
            if (updated.study) updated.last = null;
            hint.memory.pending = null;
            hint.memory.questions = [];
        }
        updated.memory = remember(hint, s, proposal);
        const repair =
            typeof options.repair === "function" ? options.repair(proposal) : options.repair;
        observe(updated, s, prompt, proposal, presented.boards, repair);
        strategy.assess?.(updated, prompt, proposal);
        // Translating the task does not provide an answer. Translating a learner's
        // own expression can provide part of the solution.
        if (assistance && (assistance !== "translate" || directive?.query)) updated.assisted = true;
        else if (learnerAnswer || resetTopic) {
            delete updated.assisted;
            // Keep the copied text in study.shown, not an indefinite dependency on the last hint.
            if (updated.study || prompt.goal.startsWith("FREE_PRACTICE_A2 "))
                delete updated.example;
        }
    }
    const accepted = !!proposal;
    if (!accepted && s.study) {
        // ARCHITECT: Record the call, never advance a rejected educational step.
        const failed = { ...s, usage, remaining, finalReserve };
        if (final) return { ...close(failed, "limit"), accepted };
        return {
            ...local("I couldn't check that reply. Please try again."),
            state: failed,
            accepted,
        };
    }
    if (proposal && requestedEnd)
        return { ...close(updated, "student", proposal.speech), accepted };
    if (proposal && strategy.complete?.(updated))
        return { ...close(updated, "natural", proposal.speech), accepted };
    const closingSpeech =
        (options.scripted ||
            (options.live && options.showFinalReaction && final) ||
            (directive && final)) &&
        proposal?.action === "FINISH_LESSON"
            ? proposal.speech
            : undefined;
    if (s.phase === "Closing") return { ...close(updated, "limit", closingSpeech), accepted };
    const active = transition(updated, "Active");
    const state = remaining === 0 && finalReserve === 1 ? transition(active, "Closing") : active;
    if (final) return { ...close(state, "limit", closingSpeech), accepted };
    if (proposal?.action === "FINISH_LESSON")
        return { ...close(state, "natural", closingSpeech), accepted };
    const result = Result.parse({
        v: 2,
        mode: s.mode,
        phase: state.phase,
        speech,
        feedback: learnerAnswer && !assessment ? feedback : null,
        stage: { v: 2, boards: presented.boards },
    });
    return { state, result, accepted, preferenceOnly, resetTopic };
}
