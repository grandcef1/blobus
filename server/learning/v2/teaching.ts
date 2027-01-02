import { includesPhrase, revision, words } from "./evidence.ts";
import type { Proposal } from "./internal.ts";
import {
    lessonAgreement as agreement,
    focusFor,
    nonAnswer,
    lessonPast as past,
    questionPart,
} from "./practice-language.ts";
import { Prose, type Locale, type Mode } from "./public.ts";
import { guard } from "./safety.ts";

const reasons = {
    past_simple: {
        ru: "Действие уже завершилось. Поставь глагол в Past Simple.",
        en: "The action is over. Use the past simple form of the verb.",
        es: "La acción ya terminó. Usa el verbo en pasado simple.",
    },
    third_person_s: {
        ru: "В Present Simple окончание -s нужно с he, she и it. С I, you, we и they его нет.",
        en: "In the present simple, use the -s form with he, she and it. Use the base form with I, you, we and they.",
        es: "En presente simple, usa la forma con -s con he, she e it. Con I, you, we y they usa la forma base.",
    },
    be_agreement: {
        ru: "С I употребляй am, с he, she и it — is, с you, we и they — are.",
        en: "Use am with I, is with he, she and it, and are with you, we and they.",
        es: "Usa am con I, is con he, she e it, y are con you, we y they.",
    },
    word_order: {
        ru: "Между глаголом и дополнением наречие частоты не ставят. Поставь его перед глаголом.",
        en: "Keep the verb and its object together. Put the frequency adverb before the verb.",
        es: "Mantén juntos el verbo y su complemento. Pon el adverbio de frecuencia antes del verbo.",
    },
    article: {
        ru: "Перед гласным звуком употребляй an, перед согласным — a.",
        en: "Use an before a vowel sound and a before a consonant sound.",
        es: "Usa an antes de un sonido vocálico y a antes de uno consonántico.",
    },
} as const;
type Skill = keyof typeof reasons;
type Answer = {
    text: string;
    question: string;
    assessment: Proposal["assessment"];
    locale: Locale;
    mode: Mode;
    topic: string;
};

const subject =
    /^(i|you|we|they|he|she|it|my (?:friend|sister|brother|dad|mum|mom|father|mother|cousin|partner|dog|cat)) /i;
const timed =
    /\b(?:yesterday|last (?:night|week|weekend|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i;
const adverb = /^(?:never|always|usually|often|sometimes)$/;
const transitive =
    /^(?:eat|read|enjoy|play|like|love|buy|take|make|drink|visit|cook|meet|see|want|need|skip|waste)s?$|^(?:watch|watches|study|studies)$/;
const singular = /^(?:she|he|it|my )/;
function takesObject(who: string, verb: string, tail: string[]) {
    const [first, second] = tail;
    return (
        transitive.test(verb) &&
        singular.test(who) === verb.endsWith("s") &&
        !!first &&
        !adverb.test(first) &&
        !/^(?:to|in|on|at|with|for|when|and|because|after|before|from|by|as|during|about|out|up|here|there|alone|together|well|late|now|today|every|once|twice|very|i|he|she|we|they|[a-z]+ly)$/.test(
            first
        ) &&
        !Object.hasOwn(agreement, first) &&
        (!/^(?:a|an|the|my|your|our|their|his|her|its|some)$/.test(first) || !!second)
    );
}
function be(who: string) {
    return who === "i" ? "am" : singular.test(who) ? "is" : "are";
}

function articleBefore(noun: string) {
    // Omit initials, proper names and classes where spelling is a weak guide to the sound.
    if (!/^[a-z]{3,}$/.test(noun) || /^(?:h|u|eu|one|once|x|ewe)/.test(noun)) return;
    return /^[aeio]/.test(noun) ? "an" : "a";
}

function sentence(text: string) {
    const line = text.trim();
    if (
        line.length > 180 ||
        revision(line) !== line ||
        nonAnswer(line) ||
        !/^[\p{L}][\p{L} '’,-]*[.!]?$/u.test(line) ||
        line.replace(/^(?:yesterday|last \w+),/i, "").includes(",") ||
        /(?:\b(?:actually|rather|instead|sorry|correction|or|but|if|unless|since|except|until|tomorrow|no|not|cannot)\b|n['’]t\b|(?:^| )['’]|['’](?: |$)|--)/i.test(
            line
        ) ||
        !Prose.safeParse(line).success
    )
        return;
    return line;
}

// Keep the learner's spelling, punctuation and facts. Only the exact span of
// an inflection, an article or a pair of adjacent words can be changed.
function edit(line: string, question: string, confirmed: boolean, continuation = "") {
    const tokens = [...line.matchAll(/[\p{L}'’]+/gu)];
    const replace = (skill: Skill, index: number, value: string, count = 1) => {
        const first = tokens[index],
            last = tokens[index + count - 1];
        // A later sentence may already repair the form with a different object.
        if (!first || !last || !/^[a-z]+$/.test(first[0]) || includesPhrase(continuation, value))
            return;
        return {
            skill,
            suggestion:
                line.slice(0, first.index) + value + line.slice(last.index + last[0].length),
        };
    };
    const normalized = words(line);
    const who = normalized.match(subject)?.[1];
    const body = normalized.replace(/^(?:yesterday|last \w+) /, "").replace(subject, "");
    if (/\b(?:and|because|when|while|although|who|which|that|i|we|they|she|he)\b/.test(body))
        return;
    let pastContext = false;
    if (who && !timed.test(line)) {
        const i = who.split(" ").length;
        const verb = tokens[i]?.[0],
            next = tokens[i + 1]?.[0];
        if (/^(?:is|am|are)$/.test(verb) && verb !== be(who))
            return replace("be_agreement", i, be(who));
        if (
            confirmed &&
            adverb.test(next) &&
            takesObject(who, verb, normalized.split(" ").slice(i + 2)) &&
            line.includes(verb + " " + next + " ")
        )
            return replace("word_order", i, next + " " + verb, 2);
        // A past topic or an unrelated earlier question cannot date a new statement.
        const [, person, action] =
            words(questionPart(question)).match(
                /^(?:what|when|where|why|how|who) did (you|they|she|he|it|we) (\w+)\b/
            ) ?? [];
        pastContext =
            confirmed &&
            action === verb &&
            (person === "you" ? who === "i" || who === "we" : person === who);
    }
    const focus = focusFor(line, { pastContext });
    if (
        focus &&
        !/\b(?:yesterday|last \w+)['’]s\b/i.test(line) &&
        focus.verb !== "read" &&
        !(
            focus.issue === "past time" &&
            /\b(?:usually|always|often|sometimes|every|each|daily|weekly|monthly|regularly|normally|now|today|once|twice|on (?:\w+days|weekends))\b/.test(
                normalized
            )
        )
    ) {
        const skill = focus.issue === "past time" ? "past_simple" : "third_person_s";
        if (tokens[focus.slot]?.[0] === focus.verb && focus.verb !== "are" && focus.verb !== "is")
            return replace(skill, focus.slot, focus.change);
    }
    if (!confirmed) return;
    for (let i = 1; i < tokens.length - 1; i++) {
        const token = tokens[i][0];
        if (token !== "a" && token !== "an") continue;
        const article = articleBefore(tokens[i + 1][0]);
        if (article && article !== token) return replace("article", i, article);
    }
}

// Assessment is about the answer to the current task. A grammar task may
// fail its criterion solely because of the form. A conversation may succeed.
export function selectCorrection({ text, question, assessment: a, locale, mode }: Answer) {
    const r = a?.rubric;
    if (
        !r ||
        r.understandable !== "yes" ||
        r.needsClarification !== "no" ||
        r.grammarCorrect === "yes" ||
        (a.verdict !== "minor" && a.verdict !== "relevant") ||
        (r.relevant !== "yes" &&
            !(mode === "grammar" && a.verdict === "minor" && r.grammarCorrect === "no"))
    )
        return;
    const parts = text
        .trim()
        .replace(/^(?:yes|no),? +/i, "")
        .split(/(?<=[.!]) +/);
    if (parts.length > 2 || !parts.every(sentence) || guard(text, locale, true)) return;
    const confirmed = r.grammarCorrect === "no";
    for (const [i, quote] of parts.entries()) {
        if (includesPhrase(question, quote)) continue;
        const change = edit(quote, parts.length === 1 ? question : "", confirmed, parts[i + 1]);
        if (!change) continue;
        if (guard(change.suggestion, locale, true) || !Prose.safeParse(change.suggestion).success)
            return;
        return {
            kind: "CorrectionBoard" as const,
            quote,
            ...change,
            reason: reasons[change.skill][locale],
        };
    }
}

// Additional positive evidence only. The caller still checks independence,
// novelty and the model's evaluation of the new turn.
export function verifiedTransfer(text: string, skill: string): boolean {
    const line = sentence(text);
    if (!line) return false;
    const normalized = words(line);
    const core = normalized.replace(/^(?:yesterday|last \w+) /, "");
    const who = core.match(subject)?.[1];
    if (!who) return false;
    const [verb, next, ...tail] = core.slice(who.length + 1).split(" ");
    switch (skill) {
        case "past_simple":
            return Object.values(past).includes(verb);
        case "third_person_s":
            return (
                singular.test(who) &&
                !timed.test(line) &&
                Object.values(agreement)
                    .filter((v) => v !== "is")
                    .includes(adverb.test(verb) ? next : verb)
            );
        case "be_agreement":
            return verb === be(who);
        case "word_order":
            return adverb.test(verb) && takesObject(who, next, tail);
        case "article":
            return [...line.matchAll(/\b(an?) ([a-z]+)\b/g)].some(
                ([, a, noun]) => a === articleBefore(noun)
            );
        default:
            return false;
    }
}
