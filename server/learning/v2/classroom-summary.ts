import { practiceTask, strategyFor } from "./practice-modes.ts";
import { includesPhrase } from "./evidence.ts";
import { violatesAvoid } from "./safety.ts";
import type { State } from "./internal.ts";
import type { Locale, Mode } from "./public.ts";
import type { View } from "./cafe-public.ts";

export function openingFor(mode: Mode, ui: Locale) {
    if (ui === "ru") return strategyFor(mode).opening ?? "Выбери тему. Напиши её по-английски.";
    return {
        en: {
            speaking: "Choose a topic and write it in English.",
            interview: "Enter a job title in English. Use fictional experience.",
            grammar: "Name a grammar topic in English or try the suggested examples.",
            general: "Describe an everyday situation in English or try the suggested one.",
        },
        es: {
            speaking: "Elige un tema y escríbelo en inglés.",
            interview: "Escribe un puesto en inglés. Usa una experiencia ficticia.",
            grammar: "Indica un tema de gramática en inglés o prueba los ejemplos sugeridos.",
            general: "Describe una situación cotidiana en inglés o prueba la sugerida.",
        },
    }[ui][mode];
}

const changes = {
    "past time": {
        ru: "Для события в прошлом нужен глагол в прошедшем времени.",
        en: "A past event needs a past tense verb.",
        es: "Para un hecho pasado se usa un verbo en pasado.",
    },
    "subject and verb": {
        ru: "Форма глагола зависит от подлежащего.",
        en: "The verb form needs to agree with its subject.",
        es: "El verbo debe concordar con el sujeto.",
    },
};

// The engine has already checked each sample against this topic. A transcript
// line by itself says nothing about whether it came from a hint or an echo.
export function confirmedExamples(
    state: State,
    locale: Locale,
    example?: string,
    assistedExample?: string,
    repair?: { before: string; after: string; issue: string }
): View["examples"] {
    const allowed = (text?: string) =>
        !!text && !violatesAvoid(text, state.memory?.avoid ?? [], false);
    const { study } = state;
    const verified = (kind: "independent" | "assisted") =>
        study?.samples.findLast(
            (sample) =>
                sample.skill !== "recognize" &&
                allowed(sample.text) &&
                // A communicative task can succeed despite a visible form correction.
                !state.review.some((edit) => includesPhrase(sample.text, edit.quote)) &&
                state.evidence.some(
                    (e) =>
                        e.answerId === sample.answerId &&
                        e.completed &&
                        e.source?.kind === kind &&
                        (kind !== "independent" || e.rubric?.independent === "yes")
                )
        )?.text;
    const independent = study ? verified("independent") : example;
    const assisted = study ? verified("assisted") : assistedExample;
    const edit = study ? study.revision : repair;
    const issue = repair?.issue;
    const reason =
        !study && (issue === "past time" || issue === "subject and verb")
            ? changes[issue][locale]
            : undefined;
    return {
        ...(allowed(independent) ? { independent } : {}),
        ...(allowed(assisted) ? { assisted } : {}),
        ...(edit && allowed(edit.before) && allowed(edit.after)
            ? { revision: { before: edit.before, after: edit.after, reason } }
            : {}),
    };
}

const tips = {
    en: {
        request: "Make a specific request and add one detail.",
        clarify: "Ask about one detail you still need.",
        confirm: "Confirm the arrangement in your own words.",
        recognize: "Find the exact words that show the target form.",
        produce: "Write your own sentence with this form.",
        transfer: "Use the same form in a different situation.",
        background: "Link your experience to the role in two sentences.",
        example: "Describe one task and your part in it.",
        outcome: "Explain what changed as a result of your action.",
        communicate: "Give a reason for your answer and add one example.",
    },
    es: {
        request: "Haz una petición concreta y añade un detalle.",
        clarify: "Pregunta por un detalle que aún necesites.",
        confirm: "Confirma el acuerdo con tus propias palabras.",
        recognize: "Busca las palabras exactas que muestran la forma estudiada.",
        produce: "Escribe tu propia frase con esta forma.",
        transfer: "Usa la misma forma en otra situación.",
        background: "Relaciona tu experiencia con el puesto en dos frases.",
        example: "Describe una tarea y tu papel en ella.",
        outcome: "Explica qué cambió gracias a tu acción.",
        communicate: "Justifica tu respuesta y añade un ejemplo.",
    },
};

// ARCHITECT: Select a task from this checkpoint only. Neither archived text
// nor the position of a line in a summary establishes a next step.
export function studyNextStep(state: State, locale: Locale) {
    const { study, mode } = state;
    if (!study || mode === "speaking" || !state.topic) return;
    const next = study.extended || study.step < 3 ? practiceTask(mode, study.step) : undefined;
    const review =
        !next && study.extended
            ? study.samples.findIndex(
                  (sample) =>
                      !violatesAvoid(sample.text, state.memory?.avoid ?? [], false) &&
                      ((sample.attempts ?? 1) > 1 ||
                          state.evidence.some(
                              (e) => e.answerId === sample.answerId && e.source?.kind === "assisted"
                          ))
              )
            : -1;
    const task = next ?? (review >= 0 ? practiceTask(mode, review) : undefined);
    if (task) return locale === "ru" ? task.tip : tips[locale][task.skill];
    return {
        ru: {
            grammar: "Примени форму в вопросе или отрицании на другую тему.",
            interview: "Повтори свой пример короче, сохрани действие и результат.",
            general: "Попробуй договориться о том же с другим собеседником.",
        },
        en: {
            grammar: "Use the form in a question or negative sentence about another topic.",
            interview: "Retell your example briefly, keeping the action and the result.",
            general: "Try arranging the same thing with someone else.",
        },
        es: {
            grammar: "Usa la forma en una pregunta o frase negativa sobre otro tema.",
            interview: "Resume tu ejemplo sin perder la acción ni el resultado.",
            general: "Intenta llegar al mismo acuerdo con otra persona.",
        },
    }[locale][mode];
}

export function conversationNextStep(locale: Locale, russian: string) {
    return locale === "ru" ? russian : tips[locale].communicate;
}

export function summaryFacts(
    state: State,
    locale: "en" | "es",
    independent: number,
    helps: number,
    assisted: number,
    nextStep?: string
) {
    const { study } = state;
    return [
        ...(study
            ? [
                  locale === "en"
                      ? "Steps completed — " + study.step + "."
                      : "Pasos completados — " + study.step + ".",
              ]
            : []),
        locale === "en"
            ? "Independent answers — " +
              independent +
              ". Answers with help — " +
              assisted +
              ". Requests for help — " +
              helps +
              "."
            : "Respuestas sin ayuda — " +
              independent +
              ". Respuestas con ayuda — " +
              assisted +
              ". Solicitudes de ayuda — " +
              helps +
              ".",
        ...(nextStep ? [nextStep] : []),
    ];
}
