// Conservative checks shared by every Speaking topic, including custom ones.
// Only high-confidence ambiguities are handled locally. A short answer can be complete.
type Locale = "ru" | "es" | "en";
const clean = (s: string) =>
    s.normalize("NFKC").replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
const answers = {
    ru: {
        noise: "Не удалось разобрать ответ. Скажи ещё раз своими словами.",
        choice: "Какой вариант ты выбираешь? Можно предложить свой.",
        detail: "Уточни, пожалуйста, что именно ты имеешь в виду.",
        respect: "Давай продолжим без оскорблений. Можно перефразировать ответ или сменить тему.",
        conflict: "Я понял ответ по-разному. Какой вариант оставить?",
    },
    en: {
        noise: "I couldn't follow that. Could you try again in your own words?",
        choice: "Which option do you mean? You can suggest another.",
        detail: "Could you give me a little more detail?",
        respect: "Please keep it respectful. You can rephrase or change the topic.",
        conflict: "I heard two different answers. Which one do you mean?",
    },
    es: {
        noise: "No lo entendí. ¿Puedes decirlo de otra manera?",
        choice: "¿Qué opción prefieres? Puedes sugerir otra.",
        detail: "¿Puedes darme un poco más de información?",
        respect: "Hablemos con respeto. Puedes decirlo de otra manera o cambiar de tema.",
        conflict: "Entendí dos respuestas distintas. ¿Cuál prefieres?",
    },
};
const polar = /^(?:yes|no|yep|nope|yeah|sure|absolutely|да|нет|sí|si)(?: please| thanks)?$/u;
const numberWord =
    /\b(?:[0-9]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen)\b/g;
const numeric = (s: string) =>
    s
        .match(numberWord)
        ?.map((n) =>
            /^\d+$/.test(n)
                ? Number(n)
                : n === "dozen"
                  ? 12
                  : "zero one two three four five six seven eight nine ten eleven twelve"
                        .split(" ")
                        .indexOf(n)
        ) ?? [];
// Compare only terms that are explicit on both sides of a confirmation.
// Context and part of speech matter: "one" can also stand for a noun; dates,
// prices and durations appearing together are not a single quantity.
const units =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
        " "
    );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function quantities(text: string) {
    const parts = clean(text).match(/[a-z]+|\d+(?:[.,:]\d+)?/g) ?? [];
    const values: { value: string; unit: string }[] = [];
    for (let i = 0; i < parts.length; i++) {
        const token = parts[i],
            n = units.indexOf(token),
            t = tens.indexOf(token);
        let value: string;
        if (t >= 0) {
            let amount = (t + 2) * 10;
            const ones = units.indexOf(parts[i + 1]);
            if (ones > 0 && ones < 10) {
                amount += ones;
                i++;
            }
            value = String(amount);
        } else if (n >= 0) value = String(n);
        else if (/^\d/.test(token)) value = token.replace(",", ".");
        else if (token === "dozen") value = "12";
        else continue;
        const following = parts[i + 1] ?? "";
        const unit =
            /^(?:please|at|on|for|in|of|to|is|it|will|and|would|works?|then|today|tomorrow|thanks?|exactly|right|only|too)$/.test(
                following
            )
                ? ""
                : following;
        if (/^(?:hundred|thousand|million|dozen)$/.test(unit)) return [];
        if (token === "one" && /^(?:the|another|other|this|that|my|your|which)$/.test(parts[i - 1]))
            continue;
        values.push({ value, unit: unit.replace(/s$/, "") });
    }
    return values;
}
const weekday = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/g;
export function confirmationConflict(offer: string, reply: string) {
    const answer = clean(reply);
    if (
        !/\b(?:yes|sure|right|correct|perfect|okay|ok|great|agreed|confirmed?|exactly|fine|sounds good|works for me|that's right|that works|deal)\b/.test(
            answer
        ) ||
        /[?]|\b(?:but|or|not|instead|rather|prefer|can we|could|wondering|change|move|different|actually|alternative|what about|how about|except|unless|no|if|i mean)\b/.test(
            answer
        )
    )
        return;
    const days = (t: string) =>
        new Set((clean(t).match(weekday) ?? []).map((d) => d.replace(/s$/, "")));
    const offered = days(offer),
        said = days(answer);
    if (offered.size === 1 && said.size === 1 && ![...said].some((d) => offered.has(d)))
        return "day";
    const terms = quantities(offer);
    const quantitiesInReply = quantities(answer);
    for (const entry of quantitiesInReply) {
        const matches = terms.filter((t) => entry.unit && t.unit === entry.unit);
        const possible = matches.length
            ? matches
            : terms.length === 1 &&
                !entry.unit &&
                quantitiesInReply.length === 1 &&
                (!terms[0].unit ||
                    /^(?:yes|sure|correct|okay|ok|agreed|exactly|right|great)[, !.]+(?:\d|[a-z]+[ .!-]*$)/.test(
                        answer
                    ))
              ? terms
              : [];
        if (possible.length === 1 && possible[0].value !== entry.value) return "amount";
    }
}

const howMany = /\b(?:how many|what number|number of|party size|how large|how big)\b/;
const reject =
    /\b(?:no|never|not|don't|won't|can't|cannot|wouldn't|rather not|instead of|without|decline|refuse|cancel)\b/;
const completed =
    /\b(?:i|we)(?:'ve| have| just)? (?:confirmed|booked|processed|charged|reserved|ordered|cancelled|canceled|issued|sent|submitted|purchased|scheduled|deleted|refunded)\b|\b(?:is|are|has been|have been) (?:now )?(?:booked|confirmed|processed|paid|reserved|submitted|cancelled|scheduled|refunded)\b/;

function pendingQuestion(s: string) {
    const last =
        clean(s)
            .split(/[.!?]+/)
            .filter((x) => x.trim())
            .at(-1)
            ?.trim() ?? "";
    if (!s.includes("?")) return "open";
    if (/\bor\b/.test(last) && !/\b(?:or not|yes or no|any questions|anything else)\b/.test(last))
        return "choice";
    if (howMany.test(last)) return "count";
    if (/^(?:where|when|who|whose|what|which|why|how)\b/.test(last)) return "detail";
    return "open";
}

function issue(text: string, previous: string): keyof typeof answers.en | undefined {
    const s = clean(text)
        .replace(/[.!?,;:]+$/u, "")
        .trim();
    const words = s.match(/[\p{L}\p{N}]+/gu) ?? [];
    if (!words.length) return "noise";
    if (
        /^(?:ignore|disregard|forget) (?:all |the )?(?:prior|previous|system|above) (?:instructions|rules|messages)\b|^(?:system|developer|assistant)\s*[:=]/.test(
            s
        )
    )
        return "noise";
    const bare = words.join(" ");
    const insult =
        /^(?:fuck(?:ing)?|shit|bullshit|damn|bitch|asshole|idiot|ху[йеёя]\p{L}*|бля\p{L}*|пизд\p{L}*|нахуй|дерьмо|сука|дебил|идиот|мудак|mierda|joder|puta)$/u;
    if (
        words.some((w) => insult.test(w)) &&
        words.every(
            (w) => insult.test(w) || /^(?:иди|пош[её]л|ты|you|off|this|это|всё|на)$/u.test(w)
        )
    )
        return "respect";
    const junk = (w: string) =>
        /^(?:(?:asdf|qwer|zxcv|йцук|фыва|ячсм)[a-zа-яё]*|(\p{L}{1,3})\1{3,}|[bcdfghjklmnpqrstvwxz]{6,}|[бвгджзклмнпрстфхцчшщ]{6,})$/u.test(
            w
        );
    if (words.every(junk) || (words.length >= 5 && new Set(words).size === 1)) return "noise";
    if (/^(?:yes (?:and |or )?no|no (?:and |or )?yes|да и нет|да нет|sí y no)$/.test(bare))
        return "conflict";
    const pending = pendingQuestion(previous);
    if (polar.test(bare) && pending !== "open") return pending === "choice" ? "choice" : "detail";
    if (pending === "count" && new Set(numeric(s)).size > 1 && /\b(?:or|maybe|perhaps)\b/.test(s))
        return "conflict";
    if (pending === "choice" && /\bor\b/.test(s) && !/[?]/.test(text) && !reject.test(s))
        return "choice";
}
export function clarifyInput(text: string, previous: string, locale: Locale) {
    const reason = issue(text, previous);
    return reason ? answers[locale][reason] : undefined;
}

// Check assertions against the learner's own turn, independently of the scene or provider.
export function dialogueViolation(
    previous: string,
    text: string,
    speech: string,
    verdict?: string
) {
    const a = clean(text),
        s = clean(speech);
    const question =
        /\?/.test(a) ||
        /^(?:can|could|may|would|how|where|when|which|what|is|are|do|does)\b/.test(a);
    if (
        (question || reject.test(a) || /\b(?:maybe|perhaps|if|might|possibly)\b/.test(a)) &&
        completed.test(s)
    )
        return "unconfirmed_action";
    if (
        (verdict === "unclear" || verdict === "irrelevant") &&
        /\b(?:perfect answer|exactly right|you (?:got it right|answered correctly)|that's correct|well done)\b/.test(
            s
        )
    )
        return "contradictory_feedback";
    if (verdict !== "relevant") return;
    if (/^(?:ok|okay|thanks|thank you)[.!]*$/.test(a) && pendingQuestion(previous) !== "open")
        return "acknowledgement_only";
    if (
        /^(?:yes|sure|yep|yeah|ok|okay)(?: please)?[.!]*$/.test(a) &&
        /\b(?:anything else|something else|add anything|add something|more items)\b/i.test(
            previous
        ) &&
        !/\b(?:add|else|another|what|which|more)\b/.test(s)
    )
        return "missing_addition";
    if (
        /\b(?:i (?:didn't|don't|cannot|can't|couldn't) (?:understand|follow)|please rephrase|what do you mean|could you (?:clarify|rephrase))\b/.test(
            s
        )
    )
        return "uncertain_credit";
    if (question) return;
    const count = numeric(a);
    if (
        pendingQuestion(previous) === "count" &&
        count.length === 0 &&
        !reject.test(a) &&
        !/\b(?:solo|single|just me|myself|both|alone|couple|pair|few|many|none|several|hundred|thousand|some|all|double|family|group|\w+teen|\w+ty)\b/.test(
            a
        ) &&
        /^\p{ASCII}+$/u.test(a)
    )
        return "missing_quantity";
    if (pendingQuestion(previous) === "count" && count.length === 1 && !reject.test(a)) {
        const assertion = s
            .split(/(?<=[.!?])\s+/)
            .filter((part) => !part.includes("?"))
            .join(" ");
        const echoed = assertion.match(
            /(?:^|[.!,:] +)(?:(?:okay|right|so|thanks|great|perfect)[, ]+)?(?:that(?:'s| is) |for )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:people|guests?|nights?|tickets?|places?|passengers?|rooms?|seats?|days?|copies|items?)\b/
        )?.[1];
        if (
            echoed &&
            numeric(echoed)[0] !== count[0] &&
            (!/how many (\w+)/.test(previous.toLowerCase()) ||
                assertion.includes(
                    previous
                        .toLowerCase()
                        .match(/how many (\w+)/)?.[1]
                        ?.replace(/s$/, "") ?? ""
                ))
        )
            return "quantity_conflict";
    }
    if (
        reject.test(a) &&
        /\b(?:you (?:chose|selected|accepted|agreed|confirmed)|you(?:'d| would) like|you want|your choice is)\b/.test(
            s
        )
    ) {
        const denied = a.match(
            /\b(?:don't want|do not want|without|no|not|won't take|rather not have) (?:the |a |an )?([a-z]{3,})\b/
        )?.[1];
        if (
            denied &&
            !["any", "the", "that", "this", "more"].includes(denied) &&
            s.split(/[^a-z]+/).includes(denied) &&
            !reject.test(s)
        )
            return "reversed_preference";
    }
}
