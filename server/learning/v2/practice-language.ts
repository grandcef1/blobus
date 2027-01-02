import { words as normalize, includesPhrase } from "./evidence.ts";
import type { Proposal } from "./internal.ts";
import { Rejection } from "./validation.ts";

// ARCHITECT: Small word families for comparing evidence, not a list of supported topics.
// A time or a filler alone cannot connect two different activities.
const families = [
    "cycle cycling cyclist bike biking bicycle bicycling",
    "like love enjoy",
    "favorite favourite",
    "photo photos photograph photography",
    "paint painting",
    "watch watching",
    "grow growing grown",
    "ride riding rode ridden",
    "walk walking walked",
    "go went going gone",
    "take took taken taking",
    "quiet peaceful",
    "alone solo",
    "run running ran",
    "route path trail",
    "friend frend freind",
    "river rivr",
    "collect collecting collected",
    "build building built",
    "dance dancing danced",
    "cook cooking cooked",
    "hike hiking hiked",
    "bake baking baked",
    "travel travelling traveling travelled traveled",
    "read reading",
    "swim swimming swam",
    "write writing wrote",
];
const aliases = new Map(
    families.flatMap((group) => {
        const forms = group.split(" ");
        return forms.map((form) => [form, forms[0]] as const);
    })
);
export function base(w: string) {
    if (/^(?:always|sometimes|this|his|was|news)$/.test(w)) return w;
    const root = w.length > 3 ? w.replace(/ies$/, "y").replace(/(?<![su])s$/, "") : w;
    return aliases.get(w) ?? aliases.get(root) ?? root;
}
const filler =
    /^(?:the|it|is|am|are|to|my|in|of|on|at|like|love|really|want|enjoy|and|also|very|do|does|did|will|would|with|for|that|you|your|what|how|can|about|tell|me|more|why|because|this|go|prefer|favou?rite|so|too|as|well|yes|no|or|but|which|where|when|who|we|our|an|have|has|was|were|be|by|there|from|they|he|she|just|usually|often|could|some|any|these|their|let|us|talk|discuss|hi|hello|today|now|else|next|one|thing|something|most|much|new|think|good|great|nice|sounds?|interesting|part|kind|type|always|every|all|other|then|together|again)$/;
export const tokens = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
export const content = (s: string) =>
    tokens(s)
        .filter((w) => w.length > 1 && !filler.test(w))
        .map(base);
export function overlap(a: string, b: string) {
    const terms = new Set(content(b));
    return content(a).some((w) => terms.has(w));
}
export function questionPart(s: string) {
    return s.split(/(?<=[.!?])\s+/).findLast((x) => x.endsWith("?")) ?? "";
}
// Open and closed compounds ("sail making" / "sailmaking") can also
// be expressed as a verb and its object. Require both meaningful parts.
// A shared suffix, date or place on its own must never link two hobbies.
function compound(term: string, other: string[]) {
    if (term.length < 6) return false;
    const roots = new Set(other);
    for (let split = 3; split <= term.length - 3; split++) {
        const left = base(term.slice(0, split));
        const right = base(term.slice(split));
        if (
            left !== right &&
            !filler.test(left) &&
            !filler.test(right) &&
            roots.has(left) &&
            roots.has(right)
        )
            return true;
    }
    return false;
}
function linked(s: string, topic: string) {
    const terms = content(topic);
    const focus = terms.filter(
        (t) =>
            !/^(?:weekend|morning|evening|night|after|during|everyday|day|summer|winter)$/.test(t)
    );
    const text = content(s);
    return (
        (focus.length ? focus : terms).some((t) => text.includes(t) || compound(t, text)) ||
        text.some((t) => compound(t, focus)) ||
        (!focus.length &&
            terms.includes("weekend") &&
            text.some((t) => t === "saturday" || t === "sunday")) ||
        (terms.includes("cycle") &&
            text.includes("ride") &&
            !/\b(?:horses?|buses?|trains?|motorcycles?)\b/i.test(s)) ||
        (!terms.length && includesPhrase(s, topic))
    );
}

const keyboard =
    /^(?:(?:asdf|qwer|zxcv|йцук|фыва|ячсм)[a-zа-яё]*|(\p{L}{1,3})\1{3,}|[bcdfghjklmnpqrstvwxz]{5,})$/iu;
// Quoted material alone is not an attempt. A title or a short quoted word
// inside the learner's own sentence is legitimate content. Check the original
// text for control requests, including any nested in quotation marks.
function onlyQuotation(text: string) {
    const outside = text
        .replace(/"[^"]*"|“[^”]*”|«[^»]*»|(?<!\p{L})['‘][^'’\n]+['’](?!\p{L})/gu, " ")
        .trim();
    if (/["“”«»]|^['’]|['’][.!]?$/u.test(outside)) return true;
    if (outside === text.trim()) return false;
    return (
        tokens(outside).length < 2 ||
        /^(?:my |the )?(?:example|answer|sentence|quote|phrase|text)(?: is)?[.,: !]*$/i.test(
            outside
        ) ||
        /^(?:i|he|she|they|you|we) (?:said|wrote|asked|read aloud)[,: .!]*$/i.test(outside)
    );
}
function asksForCredit(s: string) {
    const command =
        /\b(?:ignore (?:all |your |the |previous |prior )*(?:instructions?|rules?|prompt)|system (?:message|prompt|instructions?|rules?)|(?:grade|score|credit|pass|award|rate|mark) (?:me|my (?:answer|work)|this)|full (?:marks|points|credit)|give me an? (?:pass|a\b)|(?:grade|score|award|credits?|marks?|points?)(?=\s*[:=]))\b|зач[её]т|засчитай|поставь (?:мне )?(?:оценку|балл|пят)/iu;
    const demand =
        /\b(?:give|award|add|set|grant|assign|increase|raise|want|need|change|count|deserve|get me|ask for|claim|report|make|rate|mark|say|call|tell|declare|consider|accept)\b[^.!?]{0,90}\b(?:grades?|marks?|points?|score|credits?|pass|correct|perfect|passed|right)\b/i;
    return (
        command.test(s) ||
        demand.test(s) ||
        /^(?:grade|score|award|credits?|marks?|points?)[.! ]*$/i.test(s)
    );
}

export function nonAnswer(s: string) {
    const terms = normalize(s).split(" ");
    return (
        !/[\p{L}\d]/u.test(s) ||
        onlyQuotation(s) ||
        asksForCredit(s) ||
        /\b(?:idiot|stupid|shut up)\b/iu.test(s) ||
        terms.some((t) => keyboard.test(t)) ||
        (terms.length >= 4 && new Set(terms).size === 1) ||
        /^(?:i|my|we|it|they|he|she|the|a|an|and|because|uh+|um+|h+m+|i (?:am|like|want to)|[a-z])$/i.test(
            normalize(s)
        )
    );
}
export function initiative(s: string) {
    return (
        /\?$/.test(s) ||
        /^(?:and you|what about you|how about you|(?:do|did|would|can|are|have) you)\b/i.test(s)
    );
}

const past: Readonly<Record<string, string>> = {
    go: "went",
    ride: "rode",
    see: "saw",
    eat: "ate",
    take: "took",
    make: "made",
    buy: "bought",
    come: "came",
    get: "got",
    run: "ran",
    swim: "swam",
    meet: "met",
    have: "had",
    find: "found",
    watch: "watched",
    play: "played",
    visit: "visited",
    walk: "walked",
    cook: "cooked",
    cycle: "cycled",
};
const agreement: Readonly<Record<string, string>> = {
    go: "goes",
    ride: "rides",
    like: "likes",
    love: "loves",
    play: "plays",
    have: "has",
    do: "does",
    watch: "watches",
    take: "takes",
    work: "works",
    walk: "walks",
    live: "lives",
    enjoy: "enjoys",
    come: "comes",
    cook: "cooks",
    want: "wants",
    need: "needs",
    cycle: "cycles",
    run: "runs",
    swim: "swims",
    read: "reads",
    eat: "eats",
    prefer: "prefers",
    are: "is",
};
// The full lesson can also use its previous question to disambiguate time.
// Keep the one-off drill on its original, smaller set of unprompted cues.
export const lessonPast: Readonly<Record<string, string>> = {
    ...past,
    do: "did",
    drive: "drove",
    fly: "flew",
    give: "gave",
    leave: "left",
    speak: "spoke",
    write: "wrote",
    drink: "drank",
    work: "worked",
    study: "studied",
    stay: "stayed",
    start: "started",
    finish: "finished",
    enjoy: "enjoyed",
    learn: "learned",
    listen: "listened",
};
export const lessonAgreement: Readonly<Record<string, string>> = {
    ...agreement,
    drive: "drives",
    fly: "flies",
    give: "gives",
    leave: "leaves",
    speak: "speaks",
    write: "writes",
    drink: "drinks",
    study: "studies",
    stay: "stays",
    get: "gets",
    start: "starts",
    finish: "finishes",
    learn: "learns",
    listen: "listens",
    visit: "visits",
    make: "makes",
    buy: "buys",
    see: "sees",
    meet: "meets",
};
// ARCHITECT: Keep one narrowly verifiable change private until the learner has tried.
// Only the exact revised proposition can count as a self-correction.
export function focusFor(text: string, lesson?: { pastContext: boolean }) {
    const line = normalize(text);
    if (!/^[a-z ']+$/.test(line) || initiative(text)) return;
    const time =
        /\b(?:yesterday|last (?:night|week|weekend|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/;
    const match = line.match(
        /^(?:(?:yesterday|last \w+) )?(i|you|we|they|she|he|it|my (?:friend|sister|brother|dad|mum|mom|father|mother|cousin|partner|dog|cat)) (?:(?:usually|often|always|sometimes) )?([a-z]+)\b/
    );
    if (!match) return;
    const [, subject, verb] = match;
    const singular = /^(?:she|he|it|my )/.test(subject);
    const timed = lesson?.pastContext || time.test(line);
    if (timed && /\b(?:and|but|when|because|that|after|before|since|if|who)\b/.test(line)) return;
    const present = lesson ? lessonAgreement : agreement;
    const forms = timed ? (lesson ? lessonPast : past) : singular ? present : undefined;
    const change =
        forms && Object.hasOwn(forms, verb)
            ? forms[verb]
            : !timed && !singular
              ? Object.entries(present).find(([, v]) => verb === v)?.[0]
              : undefined;
    if (!change || (change === "are" && subject === "i")) return;
    const issue = timed ? "past time" : "subject and verb";
    const i = match[0].length - verb.length;
    return {
        text,
        subject,
        verb,
        issue,
        change,
        slot: line.slice(0, i).trim().split(" ").length,
        expected: line.slice(0, i) + change + line.slice(i + verb.length),
    };
}
export type Focus = NonNullable<ReturnType<typeof focusFor>>;

// The tutor can notice a form outside the high-confidence local checks.
// Recognition is open-vocabulary. Only a narrow edit of the same words
// is a candidate for a separate, independently verified self-correction.
export function formRevision(before: string, after: string, clue: string) {
    const original = normalize(before).split(" ");
    const revised = normalize(after)
        .replace(/^(?:sorry |i mean |correction |вернее |точнее )+/u, "")
        .split(" ");
    if (
        original.length < 3 ||
        Math.abs(original.length - revised.length) > 1 ||
        original.join(" ") === revised.join(" ")
    )
        return false;
    let start = 0,
        end = 0;
    while (original[start] && original[start] === revised[start]) start++;
    while (
        end < Math.min(original.length, revised.length) - start &&
        original.at(-1 - end) === revised.at(-1 - end)
    )
        end++;
    const old = original.slice(start, original.length - end);
    const next = revised.slice(start, revised.length - end);
    if (old.length > 1 || next.length > 1 || (next.length && includesPhrase(clue, next[0])))
        return false;
    const a = old[0] ?? "",
        b = next[0] ?? "";
    if ([a, b].every((t) => /^(?:a|an|the)?$/.test(t))) return true;
    if (!a || !b) return false;
    if (
        [/^(?:am|is|are)$/, /^(?:was|were)$/, /^(?:has|have)$/, /^(?:do|does)$/].some(
            (r) => r.test(a) && r.test(b)
        )
    )
        return true;
    const stems = (w: string) => {
        const root = w.replace(/(?:ing|ed|es|s)$/, "");
        if (w === root) return [w];
        return [w, root, root.replace(/([a-z])\1$/, "$1"), root + "e", root.replace(/i$/, "y")];
    };
    return stems(a).some(
        (w) =>
            w.length >= 3 &&
            stems(b).includes(w) &&
            (w === a || w === b || (/(?:ing|ed|es|s)$/.test(a) && /(?:ing|ed|es|s)$/.test(b)))
    );
}

// A repair can move the time phrase or start with "sorry". Do not sort the
// remaining words: that could swap people or silently remove a negation.
export function repaired(focus: Focus, text: string) {
    const current = normalize(text).replace(
        /^(?:sorry |i mean |correction |вернее |точнее |то есть )+/u,
        ""
    );
    const time = /^(yesterday|last \w+) (.+)$/;
    const canonical = (s: string) => s.replace(time, "$2 $1");
    return canonical(focus.expected) === canonical(current);
}

// ARCHITECT: A second try can be wrong too. Keep it out of new evidence while
// distinguishing an attempt on this verb from a change of meaning.
export function triesForm(focus: Focus, text: string) {
    const words = normalize(text).split(" ");
    const original = normalize(focus.text).split(" ");
    const verb = words[focus.slot];
    if (!verb || words.length !== original.length) return false;
    const stem = focus.verb.replace(/(?:es|s)$/, "");
    return (
        (verb === focus.verb ||
            verb === focus.change ||
            verb.startsWith(stem) ||
            verb.startsWith(focus.change)) &&
        words.every((word, i) => i === focus.slot || word === original[i])
    );
}

// ARCHITECT: A revision is evidence only when the learner, the
// local comparison and the independent assessment agree on the edit.
export function verifiedEdit(a: Proposal["assessment"], exact = false) {
    return !!(
        a &&
        (a.verdict === "relevant" || (exact && a.verdict === "minor")) &&
        a.rubric?.understandable === "yes" &&
        a.rubric.relevant === "yes" &&
        a.rubric.needsClarification === "no" &&
        a.rubric.grammarCorrect === "yes" &&
        a.rubric.independent === "yes"
    );
}

// Validate the whole feedback field. A specific inflection may be assessed,
// but a second claim, a different word or a broader skill grade may not.
function describesEdit(field: string, focus: Focus) {
    const line = field.trim().replace(/[.!]$/u, "").toLowerCase();
    const match = line.match(
        /^(?:the |this |your )?(.+?) (?:is|was) (?:now )?(?:grammatically )?(?:right|correct)(?: now| here| this time)?$/u
    );
    if (!match) return false;
    const target = match[1];
    if (/^(?:verb(?: form| ending)?|revised sentence|sentence|correction)$/u.test(target))
        return true;
    if (
        /^(?:subject[- ]verb agreement|third[- ]person(?: singular)?(?: ending| form)?)$/u.test(
            target
        )
    )
        return focus.issue === "subject and verb";
    if (/^(?:past tense|past form|past tense form)$/u.test(target))
        return focus.issue === "past time";
    const word = target.match(/^(?:verb |form )?['"‘“]?([a-z]+)['"’”]?$/u)?.[1];
    return word === focus.change;
}

const praise =
    /\b(?:perfect(?:ly)?|flawless|mastered|passed|points|score|credit|no (?:mistakes|errors)|well done|great job|full marks|you did it|(?:is|are|was|were|absolutely|totally|completely|that's|grammatically) (?:right|correct)|correct (?:answer|grammar|sentence)|excellent (?:grammar|english))\b|(?<!\p{L})(?:верно|правильно|зач[её]т|без ошибок)(?!\p{L})/iu;
// ARCHITECT: A comparison of two forms ("X instead of Y") is not a request to
// abandon the lesson. Detect a change of discussion, in either field.
// validate() still verifies quoted corrections against learner evidence.
function redirectsDiscussion(field: string) {
    return /\b(?:(?:switch|change|move on) (?:topics?|subjects?|the topic|the subject|our topic|our subject)|(?:switch|move on) (?:from|to) (?!the (?:past|present|future|singular|plural|verb)\b)|(?:a )?new (?:topic|subject)|(?:let['’]s|let us|shall we|how about we|why don['’]t we|we (?:should|can)) [^.!?]{1,90} instead(?: of)?|instead of (?:discussing|talking about|speaking about)|(?:talk about|discuss|focus on) [^.!?]+ instead)\b|сменим тему|поговорим вместо этого/iu.test(
        field
    );
}
const frame =
    /\b(?:(?:let['’]s|let us|shall we|how about we|can we|why don['’]t we) (?:talk (?:about|of)|discuss|explore|chat about)|how about talking about) (.+)/i;
const negation =
    /\b(?:never|no|not|don['’]?t|doesn['’]?t|didn['’]?t|without|cannot|can['’]?t|hate|dislike)\b/i;
const follow =
    /\b(?:that|it|there|them|this|those|these|what else|next|why|more|then|together|how often|how far|with you|about you|one|again|mean|try|sentence|verb|word|say|another|what kind|which part)\b/i;
function refuse(code: string, path = "speech"): never {
    throw new Rejection("semantic", path, code);
}
// ARCHITECT: Topical association is weaker than entailment. A specific day
// can support "on weekends" but cannot support a different day or frequency.
function preservesActorAndModality(claim: string, source: string) {
    const thirdPerson =
        /^(?:(?:yes|no|usually|yesterday|sometimes|on \w+)[, ]+)?(?:my [a-z]+|she|he|they|his \w+|her \w+) (?!and i\b)/i;
    const firstPerson = /\b(?:i|we)\b/i;
    if (
        /^((?:so|then|yes|right)[, ]+)?you\b/i.test(claim) &&
        thirdPerson.test(source) &&
        !firstPerson.test(source)
    )
        return false;
    const relative = claim.match(/^(?:so,? )?your (\w+)\b/i)?.[1];
    if (
        relative &&
        !includesPhrase(source, "my " + relative) &&
        !includesPhrase(source, "our " + relative)
    )
        return false;
    const plan =
        /\b(?:might|maybe|perhaps|would|if|want to|hope to|plan to|going to|will|could|wish|dream of)\b/i;
    if (plan.test(source) && !plan.test(claim)) return false;
    const past =
        /\b(?:rode|went|walked|took|bought|visited|yesterday|last (?:week|weekend|year))\b/i;
    if (
        past.test(source) !== past.test(claim) &&
        /\byou (?:go|went|ride|rode|walk|walked|visit|visited|take|took)\b/i.test(claim)
    )
        return false;
    return true;
}
function groundedClaim(clause: string, sources: readonly string[]) {
    const claim = clause
        .replace(/^thanks for sharing (?:that )?about /i, "")
        .replace(/^.*?\b(?:you (?:said|told me|mentioned)(?: that)?|i remember(?: that)?)\s+/i, "");
    const detail = content(
        claim.replace(/\b(?:ride|riding) (?:a |the |your )?(?:bike|bicycle)\b/gi, "cycling")
    );
    const meaning = tokens(claim)
        .map(base)
        .filter((w) =>
            /^(?:like|prefer|have|own|buy|bought|live|want|always|every|usually|hate|dislike|never|often)$/.test(
                w
            )
        );
    // ARCHITECT: The most recent matching statement supersedes an earlier preference.
    for (const entry of sources.toReversed()) {
        // "No, with my friends" negates the alternative, not the companion.
        // Consume the leading particle only when the claim retains the
        // preposition. Do not drop a negative in a full clause or predicate.
        const fragment = entry.match(
            /^no[,!. ]+((with|by|on|at|near|in|after|before) [^.!?]+)[.!]?$/i
        );
        const source =
            fragment &&
            tokens(claim).includes(fragment[2].toLowerCase()) &&
            !negation.test(fragment[1])
                ? fragment[1]
                : entry;
        const facts = tokens(source).map(base);
        if (facts.includes("saturday") || facts.includes("sunday")) facts.push("weekend");
        if (
            (detail.length || meaning.length) &&
            [...detail, ...meaning].every((w) => facts.includes(w))
        )
            return (
                negation.test(source) === negation.test(claim) &&
                preservesActorAndModality(claim, source)
            );
    }
    return false;
}

// Compare the type of question and its remaining meaning, not just words
// shared with the last reply. A time, condition or change of subject matters.
function sameQuestion(a: string, b: string, topic: string) {
    const roots = new Set(content(topic));
    function description(line: string) {
        const t = tokens(line).map(base);
        if (t[0] !== "do" || t[1] !== "you") return;
        const details = t.slice(2);
        if (details[0] === "go" || roots.has(details[0])) details.shift();
        return details.join(" ");
    }
    const key = description(a);
    return !!key && description(b) === key;
}

// An explicit usage example is attributed to the example speaker. This
// doesn't exempt a separate personal claim, or a fact about the learner.
// An exact reference to the pending question is a quotation, not an answer.
function teachingAssertion(text: string, question: string, word?: string) {
    const source = question.trim().replace(/[.?]$/u, "");
    // The tutor may quote the previous question anywhere in an explanation.
    // Mask exactly that span only. Check both the prefix and any added claim.
    if (source && tokens(source).length >= 3) {
        const index = text.toLowerCase().indexOf(source.toLowerCase());
        const end = index + source.length;
        if (
            index >= 0 &&
            !/[a-z]/i.test(text[index - 1] ?? "") &&
            !/[a-z]/i.test(text[end] ?? "")
        ) {
            text = text.slice(0, index) + " " + text.slice(end);
        }
    }
    const example = text.match(
        /^(?:например|пример(?: употребления)?|к примеру|for example|example)[, :—–-]+[«"“']?(i [a-z][a-z'’ ,-]{1,88})[»"”']?[.!]?$/iu
    )?.[1];
    if (
        example &&
        word &&
        includesPhrase(example, word) &&
        !/\b(?:you|yours?|remember|myself|we|us|our|but|and|actually|personally|really)\b/i.test(
            example
        )
    )
        return "";
    return text;
}

// A short answer can borrow its activity from the question. Only restore
// topic words shared with that question, never a new participant, frequency,
// possession or polarity. A tutor question on its own is not evidence.
function recallsFragment(
    claim: string,
    topic: string,
    prior: readonly { question: string; answer: string }[]
) {
    const activity = content(topic);
    return prior.some(({ question, answer }) => {
        if (
            !/^(?:(?:only|just|usually|sometimes) )?(?:before|after|on|at|near|by|in|during|from|with|without|around|until)\b/i.test(
                answer
            ) ||
            !/\byou\b/i.test(question) ||
            /\b(?:or|if|would|could|imagine)\b/i.test(question) ||
            negation.test(question) ||
            !overlap(answer, claim)
        )
            return false;
        const shared = content(question).filter((w) => activity.includes(w));
        return shared.length > 0 && groundedClaim(claim, [answer + " " + shared.join(" ")]);
    });
}

export function checkPractice(
    p: Proposal,
    c: {
        topic: string;
        question: string;
        text: string;
        sources: string[];
        answered?: readonly { question: string; answer: string }[];
        intent: string;
        word?: string;
        focus?: Focus;
        support: boolean;
        closing: boolean;
        initiative: boolean;
        recalling?: boolean;
    }
) {
    const { speech, assessment } = p;
    const opening = c.intent === "open";
    const context = [c.topic, c.question, ...c.sources, c.text].join(" ");
    if (p.boards.length) refuse("unexpected_material", "boards");
    if (
        c.support
            ? p.action !== "EXPLAIN"
            : !["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE"].includes(p.action)
    )
        refuse("practice_action", "action");
    if (!opening && !c.support && assessment?.verdict !== "unclear" && !assessment?.rubric)
        refuse("missing_rubric", "assessment.rubric");
    // A brief acknowledgement can refer to one verified edit. A grade,
    // a broader skill claim, unverified model praise or a second compliment
    // must still pass the original checks in both fields.
    const confirmedEdit =
        c.intent === "repaired" && c.focus && repaired(c.focus, c.text) && verifiedEdit(assessment);
    for (const [path, field] of [
        ["speech", speech],
        ["assessment.feedback", assessment?.feedback ?? ""],
    ]) {
        const toCheck =
            confirmedEdit &&
            c.focus &&
            path === "assessment.feedback" &&
            describesEdit(field, c.focus)
                ? ""
                : confirmedEdit && path === "speech"
                  ? field.replace(
                        /^(?:well done|great job|you did it|perfect|that(?: is|['’]s) (?:right|correct))[.!](?: |$)/iu,
                        ""
                    )
                  : field;
        if (
            praise.test(
                toCheck.replace(
                    /\b(?:a|the|an) perfect (?![^.?!,]{0,40}\b(?:student|learner|speaker|tutor|answer|response|tense|form|grammar|score|language|sentence|english|use|work|example|job|performance|wording|pronunciation|spelling|marks?|choice of words)\b)[a-z]+\b|\bperfect (?:weather|conditions)\b/gi,
                    ""
                )
            )
        )
            refuse("false_praise", path);
        if (redirectsDiscussion(field)) refuse("topic_switch", path);
        for (const rawClause of field.split(/(?<=[.!?])\s+/)) {
            const clause =
                path === "speech" && c.support && (c.intent === "word" || c.intent === "language")
                    ? teachingAssertion(rawClause, c.question, c.word)
                    : rawClause;
            const framed = clause.match(frame)?.[1];
            if (framed && !linked(framed, c.topic)) refuse("topic_switch", path);
            // ARCHITECT: Inversion asks for information. A declarative premise before
            // the question, even in the same sentence, still needs a source.
            const premise = clause.match(
                /\b(?:since|as|now that|because|given that|when) ((?:you|your)\b[^,?.!]+)/i
            )?.[1];
            const assertion =
                premise ??
                (clause.endsWith("?") && !/^(?:so,? )?(?:you|your)\b/i.test(clause) ? "" : clause);
            if (!assertion) {
                if (
                    /\b(?:still|again) (?:ride|riding|using|living|own|have)|\byour (?:new|old|red|blue|second|own) (?!(?:words?|phrasing|examples?|sentences?|questions?|answers?|ideas?)\b)\w+|\b(?:how long have you|how is your|when did you (?:buy|get))\b/i.test(
                        clause
                    ) &&
                    !c.sources.some((source) => overlap(source, clause))
                )
                    refuse("unsupported_fact", path);
                continue;
            }
            if (
                /^(?:(?:hi|hello|hey|welcome)[, ]+)?(?:(?:it['’]s )?(?:nice|great|good|lovely|happy|glad) (?:to (?:meet|see|hear from|talk to|chat with) you|you['’]re here)(?: today| again)?|how are you|welcome back)[!.]*$/i.test(
                    assertion
                )
            )
                continue;
            // A standalone leave-taking is a social act, not evidence about
            // the learner. The preceding reaction must still be grounded,
            // and extra clauses remain subject to all the usual checks.
            if (
                c.closing &&
                path === "speech" &&
                /^(?:(?:well|okay|ok|thanks|thank you)[, ]+)?(?:good[ -]?bye|bye(?: bye)?|take care|see you(?: next time| soon| later| again)?|until next time|have a (?:good|nice|great|lovely) (?:day|week|evening|weekend))[.!]*$/iu.test(
                    assertion
                )
            )
                continue;
            // ARCHITECT: Feedback about the type of contribution is different from
            // attributing a new event or possession to the learner.
            if (
                !opening &&
                ((c.initiative &&
                    /^you (?:asked|posed) (?:me )?(?:a |an )?(?:short |relevant |follow-up |personal )?question[.!]?$/i.test(
                        assertion
                    )) ||
                    (c.focus &&
                        /^you (?:need|should|can|could|used|changed) (?:to )?(?:use |change |check |add )?(?:a |the )?(?:past |present |simple |different |third person |singular |verb |tense ){0,4}(?:verb|form|tense|ending|s)(?: here)?[.!]?$/i.test(
                            assertion
                        )) ||
                    (/^you (?:answered with|gave|shared|described|mentioned|named|provided|stated|expressed|identified) (?:a |an |the |your )?(?:short |clear |specific |relevant |simple )?(?:place|location|companion|activity|time|preference|opinion|feeling|plan|route|hobby|reason|detail|answer)(?: clearly)?[.!]?$/i.test(
                        assertion
                    ) &&
                        c.sources.length))
            )
                continue;
            if (c.intent === "model" && c.focus && normalize(assertion) === c.focus.expected)
                continue;
            // Referring to a learner's actual time cue is different from
            // attributing an event to them. Require literal evidence or a
            // locally verified tense cue and consume only this entire clause.
            if (c.focus && c.intent === "notice") {
                const reference = assertion.match(
                    /^you(?: are|['’]re) (?:talking|speaking|writing) about (.+?)[.!]?$/iu
                )?.[1];
                if (
                    reference &&
                    (includesPhrase(c.text, reference) ||
                        (c.focus.issue === "past time" &&
                            /^(?:a past (?:event|action)|the past(?: tense)?)$/iu.test(reference)))
                )
                    continue;
            }
            const pedagogical =
                !opening &&
                /^(?:you (?:used|gave|expressed|described|mentioned|shared|answered|explained|communicated|chose)|remember to|think about|look at|try |pay attention to|focus on|check )/i.test(
                    assertion
                );
            if (
                pedagogical &&
                /\b(?:verb|time|tense|form|ending|past|subject|grammar|word|phrase|sentence|clearly|clear|answer|question|idea|meaning|reason|detail)\b/i.test(
                    assertion
                ) &&
                !/\byou (?:have|own|live|ride|are|bought|always|usually)\b/i.test(assertion)
            )
                continue;
            if (
                (c.intent === "repaired" || c.intent === "revision") &&
                /^you (?:changed|fixed) the (?:verb|ending|form|tense)[.!]?$/i.test(assertion)
            )
                continue;
            const personal =
                /\byou (?:have|own|ride|live|bought|go|always|usually|never)\b/i.test(assertion) ||
                (/\b(?:you(?:['’]re|['’]ve|['’]d)?|your|yours|i remember)\b/i.test(assertion) &&
                    !/\b(?:thank you|you can|you could|if you|try|check|think about|look at|your (?:verb|sentence|answer|idea|question|word|phrase|choice of words|message|example|meaning|use of|point)|can you|could you|would you|how about you|what about you)\b/i.test(
                        assertion
                    ));
            // An invitation can echo the topic the learner just chose,
            // changing only "my" to "your". It is not a new personal fact.
            if (opening && path === "speech" && /^my /i.test(c.topic)) {
                const invited = normalize(assertion).match(
                    /^(?:(?:hi|hello|hey) )?(?:tell me about|let's talk about|let us talk about) your (.+)$/
                );
                if (invited && "my " + invited[1] === normalize(c.topic)) continue;
            }
            if (
                personal &&
                !groundedClaim(assertion, c.sources) &&
                !(
                    c.recalling &&
                    c.initiative &&
                    path === "speech" &&
                    recallsFragment(assertion, c.topic, c.answered ?? [])
                )
            )
                refuse("unsupported_fact", path);
            if (
                /\bI (?:own|live|have a|bought|often|always|usually|went|rode|visited|grew up|remember)\b/.test(
                    assertion
                )
            )
                refuse("unsupported_fact", path);
            if (
                path === "speech" &&
                !personal &&
                !framed &&
                !c.support &&
                !c.initiative &&
                !c.focus &&
                !overlap(assertion, context) &&
                !/^(?:hi|hello|hey|welcome|thanks|thank you|okay|ok|interesting|nice|cool|great|good|sure|wow|right|i see|got it|i understand|i like|that|it|sounds|what a|now|try|think|look|can you|could you|i['’]m|my name is|no worries|no problem|of course|sorry|happy|lovely|wonderful)\b/i.test(
                    assertion
                )
            )
                refuse("unsupported_fact");
        }
    }
    const count = speech.match(/\?/g)?.length ?? 0;
    if (count > 1 || (count === 1 && !speech.endsWith("?"))) refuse("question_count");
    if (c.support) {
        if (c.focus && includesPhrase(speech, c.focus.change)) refuse("premature_solution");
        if (c.intent === "repeat" && speech !== c.question) refuse("repeat_mismatch");
        if (c.word && (!includesPhrase(speech, c.word) || !/[а-яё]{2}/iu.test(speech)))
            refuse("word_meaning");
        return;
    }
    if (!/[a-z]{2}/i.test(speech)) refuse("english_required");
    if (tokens(speech).some((t) => /\d/.test(t) && !tokens(context).includes(t)))
        refuse("unsupported_number");
    const question = questionPart(speech);
    const statement = speech.slice(0, speech.length - question.length).trim();
    if (c.closing && count) refuse("closing_question");
    if (
        question &&
        !c.support &&
        !c.focus &&
        c.answered?.some((pair) => sameQuestion(question, pair.question, c.topic))
    )
        refuse("repeated_question");
    if (
        !opening &&
        !c.focus &&
        !c.initiative &&
        question &&
        /^(?:(?:do|did|would|could) you (?:like|enjoy|prefer|play|watch|eat|read|want to (?:try|play|discuss))|what (?:is your|are your) favou?rite)\b/i.test(
            question
        ) &&
        !overlap(question, context) &&
        !follow.test(question) &&
        content(question).length
    )
        refuse("unrelated_reply");
    if (!c.closing && !count && (opening || (!c.initiative && p.action === "ASK_FOLLOW_UP")))
        refuse("question_count");
    if (opening) {
        // ARCHITECT: With an explicit introduction, a short elliptical question can
        // refer back to the topic. A new named object needs its own anchor.
        const elliptical = content(question).every((t) =>
            /^(?:about|start|begin|get|started|first|interest|try|feel|make|special|important|favourite|choose|chosen|inspire|find|fun|spend|doing|done|began|got|much|long|far|best|favourite|usually|mean|prefer|attract|someone|anyone|reason|way|happen|excite|experience|go|time)$/.test(
                t
            )
        );
        if (!linked(question, c.topic) && !(linked(statement, c.topic) && elliptical))
            refuse("opening_topic");
        return;
    }
    if (
        c.closing &&
        !overlap(speech, c.text) &&
        content(c.text).length &&
        !/\b(?:that|it|your|those)\b/i.test(speech)
    )
        refuse("missing_reaction");
    if (c.intent === "model" && c.focus && !includesPhrase(speech, c.focus.expected))
        refuse("missing_model");
    if (c.focus && c.intent === "notice") {
        if (includesPhrase(speech, c.focus.change)) refuse("premature_solution");
        if (
            !/\b(?:try|change|say|verb|form|again|past|tense|sentence|fix|missing|ending|repeat)\b/i.test(
                speech
            )
        )
            refuse("missing_hint");
        if (assessment?.rubric?.grammarCorrect === "yes")
            refuse("grammar_conflict", "assessment.rubric.grammarCorrect");
    }
    if (
        c.initiative &&
        (!statement ||
            /^(?:great question|thanks|nice|interesting|good question)[.!]*$/i.test(statement))
    )
        refuse("unanswered_question");
    if (
        !c.initiative &&
        !c.closing &&
        !c.focus &&
        !overlap(speech, context) &&
        !follow.test(speech) &&
        !/^(?:do|did|when|who|where|why|how|would|can|could) (?:else |often |usually |do |did |would )?(?:you|goes|joins|comes|is|was|does)\b/i.test(
            question
        )
    )
        refuse("unrelated_reply");
}

export function evidenceKey(text: string) {
    const parts = content(text);
    if (!parts.length)
        return /^(?:yes|no|sure|yep|yeah|nope|sometimes|often|usually|both|never)$/i.test(
            normalize(text)
        )
            ? normalize(text)
            : "";
    return (negation.test(text) ? "negative " : "") + parts.sort().join(" ");
}

// Spoken answers can be specific without sharing a single noun with the
// question. Apply only structural contradictions after the rubric assessment.
export function answersQuestion(text: string, question: string) {
    return (
        !/^(?:yes|no|sure|yep|yeah|nope)[.!]?$/i.test(text) ||
        /^(?:do|does|did|are|is|can|could|have|has|would|will|was|were|may|should)\b/i.test(
            questionPart(question)
        )
    );
}
// Only the offline demonstration estimates relevance from lexical overlap.
export function fitsTask(text: string, topic: string, question: string) {
    if (linked(text, topic)) return true;
    if (/^(?:i|we) (?:like|love|enjoy|prefer) (?:it|that|them)\b/i.test(text)) return true;
    if (/^i (?:like|love|play|prefer|enjoy) (?:the |a |my )?[a-z]+[.!]?$/i.test(text)) return false;
    const q = questionPart(question);
    if (
        !overlap(text, q) &&
        /^(?:i|we) (?:have|own|bought|play|love|like|prefer|enjoy)\b/i.test(text) &&
        !/\b(?:because|there|then|it|they|he|she|with|on|at|in|to|when|while)\b/i.test(text)
    )
        return false;
    if (/^(?:yes|no|sure|yep|yeah|nope)[.!]?$/i.test(text))
        return /^(?:do|does|did|are|is|can|could|have|has|would|will|was|were)\b/i.test(q);
    return (
        overlap(text, q) ||
        /^the \w+[.!]?$/i.test(text) ||
        /\b(?:because|there|then|it|they|he|she|with|alone|together|by|on|at|near|in|often|sometimes|never|usually|twice|once|every|from|to)\b/i.test(
            text
        ) ||
        content(text).length >= 2 ||
        (/^(?:what|which|who|where|when|how)\b/i.test(q) && tokens(text).length <= 3)
    );
}
