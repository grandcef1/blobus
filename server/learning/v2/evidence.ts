import { learningPart, helpType } from "./intents.ts";
import type { State, Prompt, Proposal } from "./internal.ts";
import { violatesAvoid } from "./safety.ts";
import { Prose } from "./public.ts";

export function words(text: string) {
    return text
        .normalize("NFKC")
        .toLowerCase()
        .replace(/’/g, "'")
        .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ")
        .trim();
}
export function includesPhrase(text: string, phrase: string) {
    const key = words(phrase);
    return !!key && (" " + words(text) + " ").includes(" " + key + " ");
}
export function revision(text: string) {
    return text
        .split(
            /(?:\bsorry\b|\bi mean\b|\bcorrection\b|то есть|вернее|точнее|perdón|quise decir)[, :—-]*/iu
        )
        .at(-1)!
        .trim();
}

function sharesPhrase(example: string, answer: string) {
    const parts = words(answer).split(" ");
    const source = " " + words(example) + " ";
    return parts.some(
        (_, i) =>
            i + 2 < parts.length && source.includes(" " + parts.slice(i, i + 3).join(" ") + " ")
    );
}

function recent(values: string[], value: string, limit = 2) {
    if (value && Prose.safeParse(value).success)
        values.splice(
            0,
            values.length,
            ...[value, ...values.filter((x) => x !== value)].slice(0, limit)
        );
}

// The answer id and UTF-16 range reference the original receipt. Do not copy
// learner messages into the evidence ledger or expose model rubrics on stage.
export function observe(
    next: State,
    previous: State,
    p: Prompt,
    x: Proposal | { action: "LOCAL_GAP"; assessment: Proposal["assessment"]; boards: [] },
    visible: Proposal["boards"],
    repair?: "assisted" | "selfCorrection"
) {
    const { command, answerId, topic } = p;
    const o: NonNullable<State["observations"]> = structuredClone(
        previous.observations ?? {
            studied: [],
            explained: [],
            independent: [],
            assisted: [],
            selfCorrection: [],
            repetition: [],
            corrected: [],
            revisit: [],
        }
    );
    next.observations = o;
    // Keep material fields separate, including both sides of comparisons. Only
    // use boards that survived validation and presentation (no deferred answers).
    const help = helpType(command);
    const fresh = command.kind === "topic" || topic !== previous.topic;
    const advance = fresh || x.assessment?.verdict === "relevant";
    if (advance) delete next.example;
    const shown = visible.flatMap((b) => {
        switch (b.kind) {
            case "ComparisonBoard":
                return [b.left, b.right];
            case "ExplanationBoard":
                return help === "translate" ? [] : [b.text];
            case "CorrectionBoard":
                return [b.suggestion];
            case "RetryBoard":
                return [b.hint];
        }
    });
    if (!advance) shown.push(...(previous.shown ?? []));
    if (shown.length) next.shown = [...new Set(shown)].slice(0, 8);
    else delete next.shown;
    recent(o.studied, topic, 3);
    if (x.action !== "LOCAL_GAP" && help !== "translate" && (help || x.action === "EXPLAIN")) {
        if (help !== "harder" && help !== "easier") {
            recent(
                o.explained,
                x.speech.split(/(?<=[.!?])\s+/u).find((sentence) => sentence.length > 12) ??
                    x.speech
            );
        }
        next.example = x.speech;
    }
    const { practice } = learningPart(command);
    const a = x.assessment;
    if (command.kind === "answer" && practice && a && a.verdict !== "unclear") {
        const finalPart = revision(practice) || practice;
        const start = command.text.indexOf(practice) + practice.lastIndexOf(finalPart);
        const corrected =
            x.action === "LOCAL_GAP"
                ? undefined
                : x.boards.find((b) => b.kind === "CorrectionBoard");
        const displayed = fresh ? [] : (previous.shown ?? []);
        const repeated =
            displayed.some((t) => includesPhrase(t, finalPart)) ||
            [previous.example, previous.previousSpeech].some(
                (t) =>
                    t &&
                    includesPhrase(t, finalPart) &&
                    (previous.assisted || words(finalPart).includes(" "))
            );
        const kind = repeated
            ? "repetition"
            : previous.assisted ||
                previous.example ||
                repair === "assisted" ||
                displayed.some((t) => sharesPhrase(t, finalPart))
              ? "assisted"
              : repair === "selfCorrection" ||
                  (finalPart !== practice &&
                      practice.indexOf(finalPart) > 0 &&
                      practice.slice(0, practice.lastIndexOf(finalPart)).trim().split(/\s+/)
                          .length > 2)
                ? "selfCorrection"
                : a.rubric && a.rubric.independent !== "yes"
                  ? "uncertain"
                  : "independent";
        const rubric =
            a.rubric && kind !== "independent" && a.rubric.independent === "yes"
                ? { ...a.rubric, independent: "unknown" as const }
                : a.rubric;
        next.evidence = [
            ...previous.evidence,
            {
                answerId,
                skill: p.study?.skill ?? "communicate",
                verdict: a.verdict,
                ...(rubric ? { rubric } : {}),
                source: { start, end: start + finalPart.length, kind },
            },
        ];
        // Report the task or a known taught expression, never a new personal fact.
        const target =
            previous.memory?.expressions.find((t) => includesPhrase(finalPart, t)) ??
            previous.topic ??
            topic;
        if (a.verdict === "relevant" && kind !== "uncertain") recent(o[kind], target);
        if (corrected) {
            o.corrected = [corrected, ...o.corrected].slice(0, 2);
            recent(o.revisit, corrected.suggestion);
            if (!next.review.includes(corrected)) next.example = corrected.suggestion;
        } else if (a.verdict !== "relevant" || kind === "assisted" || kind === "repetition")
            recent(o.revisit, target);
    }
    const avoid = next.memory?.avoid ?? [];
    if (avoid.length) {
        for (const list of Object.values(o)) {
            for (let i = list.length - 1; i >= 0; i--) {
                const item = list[i];
                if (
                    violatesAvoid(
                        typeof item === "string" ? item : item.quote + " " + item.suggestion,
                        avoid,
                        false
                    )
                )
                    list.splice(i, 1);
            }
        }
        if (next.example && violatesAvoid(next.example, avoid, false)) delete next.example;
        if (next.shown) next.shown = next.shown.filter((t) => !violatesAvoid(t, avoid, false));
    }
}
