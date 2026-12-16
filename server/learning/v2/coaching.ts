import { z } from "zod";
import type { State, Proposal, Prompt } from "./internal.ts";
import { Prose, type Command } from "./public.ts";
import { guard } from "./safety.ts";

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
    /\b(?:name|home|school|address|street|health|phone|email|contact|age|religion|hospital|live|password|parents?|secret|medical|social|account|born|disease|diagnosis)\b|адрес|телефон|школ|contraseña|dirección|colegio/iu;
const safePhrase = /^[\p{L}][\p{L} ’'-]{0,47}$/u;
function allowed(x: string) {
    return safePhrase.test(x) && !sensitive.test(x) && !guard(x, "en");
}
export function helpType(c: Command) {
    if (c.kind === "help") return c.request;
    if (c.kind !== "answer") return null;
    const t = c.text;
    if (
        /^(?:please )?(?:translate|can you translate|could you translate|переведи|переведите|traduce|¿?puedes traducir)/iu.test(
            t
        )
    )
        return "translate";
    if (
        /what does .+ mean|explain (?:the )?(?:word|expression|phrase)|что значит|qué significa/iu.test(
            t
        )
    )
        return "word";
    if (
        /why (?:do|did|is|are)|grammar rule|explain (?:the )?rule|объясни правило|por qué se usa/iu.test(
            t
        )
    )
        return "rule";
    if (/don't understand|do not understand|не понимаю|no entiendo|say that again/iu.test(t))
        return "simplify";
    if (
        /don't know (?:what|how)|how (?:do|can) i say|не знаю|как сказать|no sé|cómo (?:se dice|digo)/iu.test(
            t
        )
    )
        return "scaffold";
    return null;
}
function topicFrom(text: string) {
    const t = text
        .match(
            /(?:^|[.!?]\s+)(?:can we talk about|let['’]s talk about|could we discuss|давай поговорим (?:о|про)|¿?podemos hablar de|hablemos de) (.+?)(?: instead)?[?.!]*$/iu
        )?.[1]
        ?.trim();
    return t && allowed(t) ? t : null;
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
    const s = text.normalize("NFKC").toLowerCase();
    return m.avoid.some((t) => s.includes(t.toLowerCase().replace(/(\p{L}{3})s$/u, "$1")));
}
export function coach(p: Prompt, s: State, level: string) {
    const c = p.command,
        t = c.kind === "answer" ? c.text : "",
        help = helpType(c);
    const memory = structuredClone(s.memory ?? blank());
    const requested = topicFrom(t);
    for (const line of t.split(/[.?!;]/).map((x) => x.trim())) {
        const avoid = line.match(
            /(?:please )?(?:avoid|do not discuss|don't talk about|не обсуждай|не говори про|evita|no hables de) (.+)$/iu
        )?.[1];
        if (
            avoid &&
            safePhrase.test(avoid) &&
            !sensitive.test(avoid) &&
            !memory.avoid.includes(avoid) &&
            !guard("Please avoid " + avoid + ".", "en")
        )
            memory.avoid.unshift(avoid);
        if (!help && !sensitive.test(line)) {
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
    const topic = requested && !restricted(memory, requested) ? requested : null;
    if (topic) {
        memory.questions = [];
        memory.pending = null;
    }
    for (const a of [memory.preferences, memory.facts, memory.expressions])
        for (let i = a.length - 1; i >= 0; i--) if (restricted(memory, a[i])) a.splice(i, 1);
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
        : topic
          ? "Change Topic"
          : help === "simplify"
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
    const target = help === "translate" ? p.previousSpeech : null;
    return {
        intent,
        help,
        target,
        topic,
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
    if (h.help) m.pending ??= s.previousSpeech.slice(0, 180);
    else if (h.intent === "Introduce" || p.boards.some((b) => b.kind === "RetryBoard"))
        m.pending = p.speech.slice(0, 180);
    else if (p.assessment?.verdict === "relevant") m.pending = null;
    const key = questionKey(p.speech);
    if (key && !sensitive.test(key)) put(m.questions, key);
    m.lead = p.speech.split(" ").slice(0, 2).join(" ").slice(0, 48).trim() || null;
    if (m.lead && !Prose.safeParse(m.lead).success) m.lead = null;
    if (
        m.pending &&
        (!Prose.safeParse(m.pending).success ||
            sensitive.test(m.pending) ||
            guard(m.pending, "en", true))
    )
        m.pending = null;
    m.lastIntent = h.intent;
    return compact(m);
}
