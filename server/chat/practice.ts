import type { LessonState, PendingTask } from "./lessonState.ts";
import type { RuleLocale } from "./corrections.ts";

// Ключ выбирает проверенный сервером паттерн. В счётчики не попадает произвольная формулировка модели.
const practice = {
    past_simple: [
        "Past Simple",
        "Tell me one thing you did yesterday.",
        "Расскажи, что ты сделал вчера.",
        "Cuenta algo que hiciste ayer.",
    ],
    third_person_s: [
        "He / she / it + -s",
        "Describe something a friend does every day.",
        "Что твой друг делает каждый день?",
        "¿Qué hace un amigo cada día?",
    ],
    article: [
        "a / an / the",
        "Name a thing in your room. Describe it using the.",
        "Назови предмет в комнате. Опиши его с артиклем the.",
        "Nombra algo en tu habitación. Descríbelo con el artículo the.",
    ],
    there_is_question: [
        "Is there…?",
        "Ask if there is a café nearby.",
        "Спроси, есть ли поблизости кафе.",
        "Pregunta si hay una cafetería cerca.",
    ],
    there_is_negative: [
        "There isn’t…",
        "Name something missing from this place using there isn’t.",
        "Скажи, чего здесь нет, с помощью there isn’t.",
        "Di qué falta aquí con there isn’t.",
    ],
    negation_apostrophe: [
        "don’t / doesn’t",
        "Say one thing you don’t usually do.",
        "Скажи, чего ты обычно не делаешь.",
        "Di algo que no sueles hacer.",
    ],
    collocation_have: [
        "have + noun",
        "Tell me when you usually have lunch.",
        "Скажи, когда ты обычно обедаешь.",
        "Dime cuándo sueles almorzar.",
    ],
    word_order: [
        "Word order",
        "Use the same word order to say something about yourself.",
        "Сохрани порядок слов и скажи что-нибудь о себе.",
        "Usa el mismo orden para decir algo sobre ti.",
    ],
    tense: [
        "Verb tense",
        "What happened next? Keep the same tense.",
        "Что произошло дальше? Сохрани время глагола.",
        "¿Qué pasó después? Mantén el tiempo verbal.",
    ],
    form: [
        "Word forms",
        "Use the same form in a sentence about yourself.",
        "Составь фразу о себе с той же формой слова.",
        "Usa la misma forma en una frase sobre ti.",
    ],
    lexis: [
        "Word choice",
        "Use the new expression in your own sentence.",
        "Составь свою фразу с этим выражением.",
        "Crea una frase con esa expresión.",
    ],
    spelling: [
        "Spelling",
        "Write a new sentence with the corrected word.",
        "Напиши новую фразу с исправленным словом.",
        "Escribe una frase con la palabra corregida.",
    ],
} as const;

const labels = {
    ru: {
        word_order: "Порядок слов",
        tense: "Время глагола",
        form: "Форма слова",
        lexis: "Выбор слова",
        spelling: "Правописание",
    },
    es: {
        word_order: "Orden de las palabras",
        tense: "Tiempo verbal",
        form: "Forma de la palabra",
        lexis: "Elección de palabras",
        spelling: "Ortografía",
    },
};

function entry(key: string) {
    const name = key === "order" ? "word_order" : key;
    return Object.hasOwn(practice, name) ? practice[name as keyof typeof practice] : null;
}

export function patternLabel(key: string, locale: RuleLocale): string {
    const name = key === "order" ? "word_order" : key;
    if (locale !== "en" && Object.hasOwn(labels[locale], name))
        return labels[locale][name as keyof typeof labels.ru];
    return entry(name)?.[0] ?? key;
}

// От применения в карточке к самостоятельной речи, без второго вызова модели.
export function quizContinuation(state: LessonState, pattern: string | null, word: string | null) {
    const exercise = entry(pattern ?? "");
    const prompts =
        exercise?.slice(1) ??
        (word
            ? [
                  `Use “${word}” in a sentence about yourself.`,
                  `Составь фразу о себе со словом «${word}».`,
                  `Crea una frase sobre ti con «${word}».`,
              ]
            : [
                  "Change one detail in the example to make it true for you.",
                  "Измени одну деталь в примере, чтобы фраза была о тебе.",
                  "Cambia un detalle del ejemplo para que hable de ti.",
              ]);
    const prompt = prompts[0]!;
    const translate = state.level === "A1" || state.level === "A2";
    return {
        prompt,
        taskTranslation:
            !translate || state.locale === "en" ? null : prompts[state.locale === "ru" ? 1 : 2]!,
    };
}

export function revealContinuation(
    next: NonNullable<PendingTask["continuation"]>,
    answer: string | null
) {
    return {
        ...next,
        task: answer === null ? next.prompt : `Correct answer: ${answer}\n${next.prompt}`,
    };
}
