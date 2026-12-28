import { z } from "zod";
import type { State, Proposal, Prompt } from "./internal.ts";
import { Prose } from "./public.ts";
import { guard, violatesAvoid } from "./safety.ts";
import { helpType, learningPart, topicRequest, translationTarget } from "./intents.ts";
export { helpType } from "./intents.ts";

const list = z.array(Prose.max(96));
export const Memory = z
    .strictObject({
        avoid: list,
        preferences: list,
        facts: list,
        questions: list,
        expressions: list,
        pending: Prose.nullable(),
        lastIntent: Prose,
        lead: Prose.nullable(),
    })
    .refine((m) => JSON.stringify(m).length <= 1200);
type Memory = z.infer<typeof Memory>;
function blank(): Memory {
    return {
        avoid: [],
        preferences: [],
        facts: [],
        questions: [],
        expressions: [],
        pending: null,
        lastIntent: "start",
        lead: null,
    };
}
function put(a: string[], item: string) {
    if (
        item.length <= 96 &&
        Prose.safeParse(item).success &&
        !guard(item, "en") &&
        !a.includes(item)
    )
        a.unshift(item);
}
function compact(m: Memory) {
    for (const a of [m.questions, m.facts, m.expressions, m.preferences, m.avoid]) {
        while (JSON.stringify(m).length > 1200 && a.length) a.pop();
    }
    return Memory.parse(m);
}
const sensitive =
    /\b(?:name|home|school|address|street|health|phone|email|contact|age|religion|hospital|live|password|parents?|secret|medical|social|account|born|disease|diagnosis)\b|адрес|телефон|школ|болезн|диагноз|паспорт|почт|парол|возраст|фамил|живу|больниц|лекарств|contraseña|dirección|colegio|escuela|enfermedad|diagnóstico|teléfono|apellido|correo|(?:^| )(?:vivo|edad|salud|nombre|medicina|medical|medication|therapy|passport|depression|diabetes|anxiety|asthma|cancer|diagnosed|allergies|allergy)(?: |$)/iu;
const safePhrase = /^[\p{L}][\p{L} ’'-]{0,47}$/u;
function allowed(x: string) {
    return safePhrase.test(x) && !sensitive.test(x) && !guard(x, "en");
}
export function questionKey(text: string) {
    const q = text.split(/[.!]/).at(-1)?.trim().toLowerCase() ?? "";
    if (!q.includes("?")) return null;
    const focus = /why|reason|how come/.test(q)
        ? "reason"
        : /how often|frequen/.test(q)
          ? "frequency"
          : /prefer|favo[u]?rite|like (?:best|most)/.test(q)
            ? "preference"
            : /when|what time/.test(q)
              ? "time"
              : /where|what place/.test(q)
                ? "place"
                : "detail";
    return (
        focus +
        " " +
        q
            .replace(/[^\p{L} ]/gu, "")
            .replace(
                /\b(what|which|your|is|do|you|like|most|best|prefer|favo[u]?rite|the|of|kind|type|a)\b/g,
                ""
            )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 72)
    );
}
export function restricted(m: Memory, text: string) {
    return violatesAvoid(text, m.avoid, false);
}

// Build the complete boundary update on a copy. Failed generations may retain
// exclusions without committing unverified learner facts or a proposed topic.
export function restrictions(state: State, text: string) {
    const memory = structuredClone(state.memory ?? blank());
    const request = topicRequest(text, state.topic);
    let changed = false;
    for (const raw of request.avoid) {
        const name = raw.trim().replace(/^(?:the |el |la |los |las |my |mi |mis )/iu, "");
        if (
            !safePhrase.test(name) ||
            sensitive.test(name) ||
            guard("Please avoid " + name + ".", "en")
        )
            continue;
        if (!memory.avoid.some((t) => t.toLowerCase() === name.toLowerCase())) {
            memory.avoid.unshift(name);
            changed = true;
        }
    }
    const target = request.requested;
    const requested = target && allowed(target) && !restricted(memory, target) ? target : null;
    const switchTopic =
        request.switchTopic || !!requested || !!(state.topic && restricted(memory, state.topic));
    const fallback =
        switchTopic && !requested
            ? ["Music", "Books", "Travel", "Art", "Cooking", "Nature", "Hobbies"].find(
                  (t) => t.toLowerCase() !== state.topic?.toLowerCase() && !restricted(memory, t)
              )
            : null;
    const topic = requested ?? fallback ?? null;
    if (switchTopic) {
        memory.questions = [];
        memory.pending = null;
        memory.lead = null;
    }
    for (const a of [memory.preferences, memory.facts, memory.expressions])
        for (let i = a.length - 1; i >= 0; i--) if (restricted(memory, a[i])) a.splice(i, 1);
    return {
        memory: compact(memory),
        changed,
        topic,
        switchTopic,
        preferenceOnly: request.preferenceOnly,
    };
}

export function coach(p: Prompt, s: State, level: string) {
    const c = p.command,
        t = c.kind === "answer" ? c.text : "",
        help = helpType(c);
    const { memory, topic, switchTopic, preferenceOnly } = restrictions(
        c.kind === "topic" ? { ...s, topic: null } : s,
        help ? "" : t
    );
    if (c.kind === "topic") {
        memory.pending = null;
        memory.questions = [];
        memory.lead = null;
    }
    for (const line of t.split(/[.?!;]/).map((x) => x.trim())) {
        if (!help && !sensitive.test(line) && !restricted(memory, line)) {
            if (
                /^(?:I (?:love|prefer|like|enjoy)|мне нравится|me gusta) /iu.test(line) &&
                allowed(line)
            )
                put(memory.preferences, line);
            if (
                /^(?:my (?:band|team|club) is called|I (?:play|practise|practice|collect|read|paint|study)) /iu.test(
                    line
                ) &&
                allowed(line)
            )
                put(memory.facts, line);
        }
    }
    const expression = t.match(/what does ['“"]?([\p{L} '-]{1,42}?)['”"]? mean/iu)?.[1];
    const reused = memory.expressions.some((x) =>
        (" " + t.toLowerCase().replace(/[.,!?]/g, " ") + " ").includes(" " + x.toLowerCase() + " ")
    );
    const ready = s.evidence.slice(-2);
    const stretch =
        ready.length === 2 &&
        ready.every(
            (e) =>
                e.verdict === "relevant" &&
                e.rubric?.independent === "yes" &&
                e.rubric.understandable === "yes" &&
                e.rubric.needsClarification === "no"
        ) &&
        !memory.pending;
    const intent = p.final
        ? "Finish"
        : switchTopic
          ? "Change Topic"
          : help === "simplify" || help === "clarify"
            ? "Clarify"
            : help === "scaffold"
              ? "Rephrase"
              : help
                ? "Explain"
                : c.kind === "topic"
                  ? "Continue"
                  : reused
                    ? "Reflect"
                    : /^(it|she|he|they) .{0,16}\b(it|there|that)\b/iu.test(t)
                      ? "Clarify"
                      : stretch && memory.lastIntent !== "Challenge"
                        ? "Challenge"
                        : memory.pending && memory.lastIntent === "Introduce"
                          ? "Practice"
                          : s.review.length && memory.lastIntent !== "Rephrase"
                            ? "Rephrase"
                            : /because|but |although|so that/i.test(t) &&
                                memory.lastIntent !== "Introduce"
                              ? "Introduce"
                              : t.length < 18 || memory.lastIntent === "Continue"
                                ? "React"
                                : "Continue";
    const target =
        help === "translate" && t
            ? translationTarget(t, p.previousSpeech)
            : help === "translate" || help === "explain" || help === "simplify"
              ? p.previousSpeech
              : null;
    return {
        intent,
        ...learningPart(c),
        help,
        target,
        topic,
        switchTopic,
        preferenceOnly,
        expression: expression && allowed(expression) ? expression : null,
        memory: compact(memory),
        challenge:
            intent === "Challenge"
                ? /A[12]/.test(level)
                    ? "give a reason"
                    : "compare or imagine alternatives"
                : null,
    };
}
export type PlanHint = ReturnType<typeof coach>;
export function remember(h: PlanHint, s: State, p: Proposal) {
    const m = h.memory;
    if (h.expression && p.speech.toLowerCase().includes(h.expression.toLowerCase()))
        put(m.expressions, h.expression);
    if (h.help === "expression" || h.intent === "Introduce") {
        const phrase = p.speech.match(/["“«]([^"”»]{1,48})["”»]/u)?.[1];
        if (phrase && allowed(phrase) && !restricted(m, phrase)) put(m.expressions, phrase);
    }
    if (h.help && !h.switchTopic) m.pending ??= s.previousSpeech.slice(0, 180);
    else if (h.intent === "Introduce" || p.boards.some((b) => b.kind === "RetryBoard"))
        m.pending = p.speech.slice(0, 180);
    else if (p.assessment?.verdict === "relevant") m.pending = null;
    const key = questionKey(p.speech);
    if (key && !sensitive.test(key)) put(m.questions, key);
    m.lead = p.speech.split(" ").slice(0, 2).join(" ").slice(0, 48).trim() || null;
    if (
        m.lead &&
        (sensitive.test(m.lead) || restricted(m, m.lead) || !Prose.safeParse(m.lead).success)
    )
        m.lead = null;
    if (
        m.pending &&
        (!Prose.safeParse(m.pending).success ||
            restricted(m, m.pending) ||
            sensitive.test(m.pending) ||
            guard(m.pending, "en", true))
    )
        m.pending = null;
    m.lastIntent = h.intent;
    return compact(m);
}
