import { QuizSchema, type Quiz } from "../../chat/contract.ts";
import { patternOf } from "../../chat/corrections.ts";
import { patternBank } from "../../chat/lessonCatalog.ts";
import { verifyQuizAnswer } from "../../chat/lessonState.ts";
import { revealText } from "../../chat/turnMachine.ts";
import { includesPhrase, words } from "./evidence.ts";
import type { Locale } from "./public.ts";

type Board = { quote: string; suggestion: string; skill?: string };
export type Exercise = { pattern: string; quiz: Quiz; hint: string };

const hints = {
    past_simple: {
        ru: "Действие уже завершилось. Выбери форму Past Simple.",
        en: "The action is finished. Choose the past simple form.",
        es: "La acción ya terminó. Elige la forma del pasado simple.",
    },
    third_person_s: {
        ru: "С he, she и it добавь к глаголу -s или -es. С I, you, we и they оставь начальную форму.",
        en: "Add -s or -es with he, she or it. Use the base form with I, you, we or they.",
        es: "Añade -s o -es con he, she o it. Usa la forma base con I, you, we o they.",
    },
    be_agreement: {
        ru: "Подбери форму be по подлежащему. С he, she и it ставим is, с you, we и they — are.",
        en: "Match be to the subject. Use is with he, she and it, and are with you, we and they.",
        es: "Elige la forma de be según el sujeto. Usa is con he, she e it y are con you, we y they.",
    },
    word_order: {
        ru: "Поставь наречие частоты между подлежащим и смысловым глаголом.",
        en: "Put the frequency adverb between the subject and the main verb.",
        es: "Pon el adverbio de frecuencia entre el sujeto y el verbo principal.",
    },
    article: {
        ru: "Послушай первый звук следующего слова. Перед гласным звуком ставим an, перед согласным — a.",
        en: "Listen to the first sound of the next word. Use an before a vowel sound and a before a consonant sound.",
        es: "Fíjate en el primer sonido de la palabra siguiente. Usa an ante un sonido vocálico y a ante uno consonántico.",
    },
    negation_apostrophe: {
        ru: "В сокращении апостроф заменяет пропущенную букву.",
        en: "An apostrophe marks the missing letter in a contraction.",
        es: "En una contracción, el apóstrofo sustituye a la letra omitida.",
    },
};

function choice(prompt: string, a: string, b: string, answerId: "a" | "b"): Quiz {
    return {
        type: "choice",
        prompt,
        options: [
            { id: "a", text: a },
            { id: "b", text: b },
        ],
        answerId,
    };
}

function gap(sentence: string, verb: string, answer: string): Quiz {
    return { type: "gap-fill", prompt: `${sentence} (${verb}, Present Simple)`, answer };
}

function order(answer: string, locale: Locale): Quiz {
    const [subject, adverb, verb, object] = answer.split(" ");
    const prompt = {
        ru: `Собери предложение. Начни с «${subject}».`,
        en: `Make a statement starting with “${subject}”.`,
        es: `Forma una oración que empiece por «${subject}».`,
    }[locale];
    return { type: "word-order", prompt, words: [verb, subject, object, adverb], answer };
}

// ARCHITECT: Select only unambiguous bank items. A gap without a lemma would also accept
// unrelated verbs, and a movable time phrase would allow several correct word orders.
function tasks(pattern: keyof typeof hints, locale: Locale): Quiz[] {
    const bank = patternBank(pattern === "be_agreement" ? "form" : pattern);
    const item = bank.find((q) => q.type === "choice");
    const choices = item ? [{ ...item, prompt: item.prompt.replace(/^[^:]+:\s*/, "") }] : [];
    const bankGap = (verb: string, answer: string) => {
        const blank = bank.find((q) => q.type === "gap-fill" && q.answer === answer);
        return blank ? [gap(blank.prompt.replace(/^[^:]+:\s*/, ""), verb, answer)] : [];
    };
    switch (pattern) {
        case "past_simple":
            return [
                ...choices,
                choice("I ___ a wallet last week.", "found", "find", "a"),
                choice("They ___ a cake yesterday.", "make", "made", "b"),
            ];
        case "third_person_s":
            return [
                ...bankGap("play", "plays"),
                gap("They ___ the bus every day.", "take", "take"),
                gap("She ___ TV after school.", "watch", "watches"),
            ];
        case "be_agreement":
            return [
                ...bankGap("be", "are"),
                gap("She ___ at home.", "be", "is"),
                gap("We ___ ready.", "be", "are"),
            ];
        case "word_order":
            return [
                ...bank.flatMap((q) =>
                    q.type === "word-order" && q.words.length === 4 ? [order(q.answer, locale)] : []
                ),
                order("They never waste food", locale),
                order("He never skips breakfast", locale),
            ];
        case "article":
            return [
                ...choices,
                choice("We need ___ new lamp.", "a", "an", "a"),
                choice("She bought ___ umbrella.", "a", "an", "b"),
            ];
        case "negation_apostrophe":
            return [
                ...choices,
                choice("He ___ eat fish.", "doesnt", "doesn't", "b"),
                choice("They ___ see us.", "didn't", "didnt", "a"),
            ];
    }
}

function skill(board: Board) {
    if (board.skill) return board.skill;
    const before = words(board.quote);
    const after = words(board.suggestion);
    const source = before.split(" ");
    const target = after.split(" ");
    const diff = source.findIndex((word, i) => word !== target[i]);
    const a = source[diff];
    const b = target[diff];
    if ((a === "a" && b === "an") || (a === "an" && b === "a")) return "article";
    if (a && b && /^(am|is|are)$/.test(a) && /^(am|is|are)$/.test(b)) return "be_agreement";
    if (a && b && (a === b + "s" || a === b + "es" || (a === "has" && b === "have")))
        return "third_person_s";
    return patternOf({ before, after, errorType: "form" }, after);
}

export function buildExercise(board: Board, locale: Locale, variant = 0): Exercise | null {
    const key = skill(board);
    if (!Object.hasOwn(hints, key) || words(board.quote) === words(board.suggestion)) return null;
    const pattern = key as keyof typeof hints;
    const candidates = tasks(pattern, locale).filter((q) => {
        const sentence =
            q.type === "word-order"
                ? q.answer
                : q.prompt.split(" (")[0].replace("___", revealText(q));
        return (
            !includesPhrase(board.suggestion, sentence) && !includesPhrase(board.quote, sentence)
        );
    });
    if (!candidates.length) return null;
    const parsed = QuizSchema.safeParse(candidates[variant % candidates.length]);
    return parsed.success ? { pattern, quiz: parsed.data, hint: hints[pattern][locale] } : null;
}

export function checkExercise(quiz: Quiz, answer: string): boolean {
    return verifyQuizAnswer(quiz, answer.replace(/’/g, "'")) === true;
}
