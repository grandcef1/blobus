import { matchesTopic, speakingTopics } from "./topics.ts";
import { helpType, translationTarget } from "./intents.ts";
import type { Prompt } from "./internal.ts";
import { Rejection } from "./validation.ts";

type Language = "en" | "es" | "ru";
export function roles(topic: string) {
    const id = speakingTopics.find((entry) => matchesTopic(entry, topic))?.id;
    if (id === "hotel") return { studentRole: "hotel guest", tutorRole: "hotel receptionist" };
    if (id === "cafe")
        return {
            studentRole: "customer",
            tutorRole: /bill/i.test(topic) ? "cafe manager" : "cafe server",
        };
    return undefined;
}

export function destination(p: Prompt, fallback: Language): Language {
    if (p.command.kind !== "answer") return fallback;
    const request = p.command.text.replace(/["«“].*?["»”]/gu, "");
    if (/(?:(?:in|into|to) Russian|на русский|al ruso)/iu.test(request)) return "ru";
    if (/(?:(?:in|into|to) Spanish|на испанский|al español)/iu.test(request)) return "es";
    if (/(?:(?:in|into|to) English|на английский|al inglés)/iu.test(request)) return "en";
    return fallback;
}

// Detect clear mismatches only. English examples can appear inside explanations.
function wrongLanguage(text: string, language: Language, translation: boolean) {
    const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
    const ru = words.filter((w) => /[а-яё]/u.test(w)).length;
    const es = words.filter((w) =>
        /^(?:el|la|los|las|un|una|es|son|se|usa|usamos|para|porque|del|en|de|que|con|por|tiempo|pasado|ayer|verbo|quiero|puedes|cuánto|cuándo|cómo|está|significa)$/u.test(
            w
        )
    ).length;
    const en = words.filter((w) =>
        /^(?:the|is|was|use|we|you|to|it|means|for|past|tense|because|say|this|that|an|in|your|here|did|when|does|with|verb)$/u.test(
            w
        )
    ).length;
    if (language === "ru") return !ru || (translation && ru * 2 < words.length);
    if (ru >= 2) return true;
    return language === "es" ? !es && en >= 2 : es >= 2 && es > en;
}

export function checkTeaching(p: Prompt, speech: string, locale: Language) {
    const help = helpType(p.command);
    const role = p.study ? undefined : roles(p.topic);
    if (
        role &&
        !help &&
        /^(?:(?:hi|hello|good morning|hi there)[.!, ]+)?(?:i have a (?:booking|reservation)|i(?:'d| would) like (?:a |to (?:order|check in))|is breakfast included|can i (?:get a|check in))/iu.test(
            speech
        )
    )
        throw new Rejection("semantic", "speech", "role_reversal");
    const translation = help === "translate";
    if (!translation && !["rule", "compare", "explain", "word", "expression"].includes(help ?? ""))
        return;
    const language = translation ? destination(p, locale) : locale;
    if (wrongLanguage(speech, language, translation))
        throw new Rejection("semantic", "speech", "wrong_language");
    if (!translation) return;
    const source =
        p.command.kind === "answer"
            ? translationTarget(p.command.text, p.previousSpeech)
            : p.previousSpeech;
    const count = (s: string) => s.match(/\p{L}+/gu)?.length ?? 0;
    if (
        (source.includes("?") && !speech.includes("?")) ||
        (count(source) >= 9 && count(speech) * 3 < count(source)) ||
        (language === "ru" && /\b[a-z]+(?:[ '’]+[a-z]+){2,}\b/iu.test(speech))
    )
        throw new Rejection("semantic", "speech", "incomplete_translation");
}
