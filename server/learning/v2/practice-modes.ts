import { Course, Prose, type Command, type CourseInput, type Mode } from "./public.ts";
import type { Directive, Prompt, Proposal, Skill, State, Strategy, Study } from "./internal.ts";
import { speaking } from "./speaking.ts";
import { confirmationConflict } from "./dialogue.ts";
import { helpType, languageQuery, topicRequest } from "./intents.ts";
import { words, includesPhrase } from "./evidence.ts";
import { nonAnswer, tokens, content, focusFor, initiative } from "./practice-language.ts";
import { violatesAvoid } from "./safety.ts";
import { Rejection } from "./validation.ts";

export function courseFor(input: CourseInput) {
    return Course.parse(typeof input === "string" ? { mode: input } : input);
}
export function newStudy(course: Course, evidenceFrom = 0): Study {
    return {
        version: 1,
        course,
        step: 0,
        tries: 0,
        helps: 0,
        samples: [],
        ...(course.mode === "interview" ? { evidenceFrom } : {}),
    };
}

type CourseMode = Exclude<Mode, "speaking">;
type Task = { skill: Skill; ask: string; label: string; tip: string };
type Programme = { goal: string; opening: string; tasks: [Task, Task, Task] };
// ARCHITECT: The strategies describe what the learner needs to demonstrate.
// The same engine handles commands, safety, quota, evidence and transitions.
const programmes: Record<CourseMode, Programme> = {
    general: {
        goal: "Arrange something in English, check one detail and agree on a change.",
        opening: "Выбери бытовую задачу по-английски или начни с предложенной ситуации.",
        tasks: [
            {
                skill: "request",
                ask: "Start a practical exchange about the chosen situation. Be the other person. Invite the learner to make a concrete request or proposal.",
                label: "Просьба или предложение",
                tip: "Сформулируй, что тебе нужно, и добавь одну важную деталь.",
            },
            {
                skill: "clarify",
                ask: "Acknowledge their request in character. Ask an open question about what THEY want to check. Leave a detail open. Do not ask them to choose, agree, or answer a yes or no question.",
                label: "Уточнение",
                tip: "Задай собеседнику один вопрос о недостающей детали.",
            },
            {
                skill: "confirm",
                ask: "Answer their question, then offer a different condition or option in this fictional exchange. Ask the learner to confirm or propose an alternative in their own words.",
                label: "Согласование изменения",
                tip: "Подтверди изменившееся условие или предложи свой вариант.",
            },
        ],
    },
    grammar: {
        goal: "Recognize a form, use it independently and use it in a different context.",
        opening: "Напиши правило по-английски или начни с предложенного контраста.",
        tasks: [
            {
                skill: "recognize",
                ask: "Show two short contrasting sentences, only one with the target form. Ask which exact word or phrase uses the target. Focus on the form, avoid guessing timing or intent. Do not identify the answer. No letter or number labels.",
                label: "Узнавание формы",
                tip: "Найди в двух примерах слово, которое выражает нужную форму.",
            },
            {
                skill: "produce",
                ask: "Ask for one original sentence using the target, with a personally chosen detail. No example to copy.",
                label: "Своя фраза",
                tip: "Составь свою полную фразу с этой формой, без образца.",
            },
            {
                skill: "transfer",
                ask: "Change the setting or subject and request a different original sentence using the same form. Do not give the answer.",
                label: "Перенос",
                tip: "Используй ту же форму в другой ситуации с новым действием или деталью.",
            },
        ],
    },
    interview: {
        goal: "Practise a job interview with a role, a concrete example and a result.",
        opening: "Укажи должность или направление по-английски. Используй вымышленный опыт.",
        tasks: [
            {
                skill: "background",
                ask: "Ask only about experience or motivation for this role. No specific incident, problem to solve, result, or identifying details yet.",
                label: "Опыт или мотивация",
                tip: "Свяжи навык или интерес с выбранной должностью.",
            },
            {
                skill: "example",
                ask: "Ask what they personally did in a specific situation. If they mentioned one already, ask how they did it. A study or personal project is enough. Do not ask for the result yet.",
                label: "Пример и действие",
                tip: "Опиши конкретную задачу и своё действие в ней.",
            },
            {
                skill: "outcome",
                ask: "Refer to the example. Ask a single question about its result or what the candidate learned.",
                label: "Результат",
                tip: "Заверши пример конкретным результатом или выводом.",
            },
        ],
    },
};
const isSimulation = (course?: Course) =>
    course?.mode === "interview" && course.format === "simulation";
export function inSimulation(state: State) {
    return isSimulation(state.study?.course);
}
export function currentTask(s: State) {
    if (!s.study || s.mode === "speaking" || s.phase === "Closed" || !s.topic || inSimulation(s))
        return;
    return programmes[s.mode].tasks[s.study.step]?.label;
}
const uncertainty =
    /^(?:i (?:do not|don['’]?t) (?:know|understand)|idk|not sure|maybe|help(?: me)?|не знаю|не понимаю|помоги|подскажи)[.!?, …]*$/iu;
function novel(text: string, samples: Study["samples"]) {
    const parts = content(text);
    return samples.every(
        (s) =>
            words(s.text) !== words(text) &&
            (parts.length
                ? parts.some((w) => !content(s.text).includes(w))
                : !includesPhrase(s.text, text))
    );
}
// Quotation is legitimate for identifying material already on the screen.
// Preserve the full reply for assessment; only extract the proposed span.
export function selectedForm(text: string) {
    return text
        .trim()
        .replace(
            /^(?:(?:well|maybe|perhaps|probably|i (?:think|guess|believe)|по-моему|я думаю|наверное)[, ]+)?(?:(?:it(?:'s|’s| is)|the (?:word|answer|phrase) is|это|слово|ответ)[,: ]+)?/iu,
            ""
        )
        .replace(/,?\s+(?:because|since|потому что|так как)\s+[^?!]+$/iu, "")
        .replace(/[.!?… ]+$/u, "")
        .replace(/^["“'«‘](.+)["”'»’]$/u, "$1")
        .trim();
}
function fromTask(text: string, s: State) {
    const sample = selectedForm(text);
    return (
        /^[a-z][a-z'’, -]*$/iu.test(sample) &&
        // Some forms span two clauses. Never combine words across the
        // contrast boundary, or treat a quoted example as production.
        [s.previousSpeech, ...(s.study?.shown ?? [])].some((line) =>
            line.split(/[.!?;]+/u).some((sentence) => includesPhrase(sentence, sample))
        )
    );
}
// Constrain only high-confidence structural errors. Other constructions are
// assessed against the chosen rule by the tutor.
function formIssue(text: string, topic: string) {
    // ARCHITECT: "read" has the same spelling in both tenses. The time
    // can come from the question rather than the learner's reply.
    const focus = focusFor(text);
    if (/^(?:past simple|simple past|past tense)$/i.test(topic) && focus?.verb === "read") return;
    if (
        /^(?:first )?conditionals?$/i.test(topic) &&
        /\b(?:if|unless) (?:the [a-z]+|my [a-z]+|i|you|he|she|it|we|they|[a-z]+) (?:will|would|won['’]t) (?!agree|help|please|kindly|be willing)\w+/i.test(
            text
        )
    )
        return "future condition";
    if (
        /^articles?$/i.test(topic) &&
        /\b(?:an (?!hon(?:est|ou?r)|hour|heir)[b-df-hj-np-tv-z][a-z]+|a (?!uni(?:t|v|f|on)|eu|us(?:e|ual)|one\b)[aeiou][a-z]+)\b/i.test(
            text
        )
    )
        return "article sound";
    if (
        /\b(?:is|are|was|were|looks?|seems?|feels?)\s+(?:more|less)\s+(?:better|worse|[a-z]{2,}(?:ier|gger|nner|ller|pper|dder))\s+than\b/i.test(
            text
        )
    )
        return "double comparative";
    return focus?.issue;
}
function fits(skill: Skill, text: string, s: State, study: Study) {
    if (skill === "recognize") return fromTask(text, s);
    if (!text || uncertainty.test(text) || !/[a-z]/i.test(text) || /[а-яё]/iu.test(text))
        return false;
    const n = tokens(text).length;
    if (
        nonAnswer(text) ||
        !novel(
            text,
            study.samples.filter((sample) => sample.skill !== "recognize")
        ) ||
        includesPhrase(s.previousSpeech, text) ||
        study.shown?.some((example) => includesPhrase(example, text))
    )
        return false;
    // Structural minimum only. A fixed list of verbs cannot establish the purpose
    // of an utterance. The provider must independently assess that purpose.
    const generic =
        /^(?:(?:well|very|please|okay|sure|fine|maybe|yes|no|right|really|great|nice|ok|just|because|only|sorry|umm?|hmm?|yeah)\s*)+$/i;
    if (generic.test(words(text))) return false;
    switch (skill) {
        case "request":
        case "confirm":
            return n >= 2;
        case "clarify":
            // Ellipsis and indirect questions are legitimate ways to ask.
            return n >= 2 || (n === 1 && text.endsWith("?"));
        case "produce":
        case "transfer":
            // Vocabulary, word order and tense are not closed lists. Only the
            // independently assessed target form can earn either of these steps.
            return n >= 2 && !formIssue(text, s.topic ?? "");
        case "background":
        case "example":
        case "outcome":
            return n >= 2 && !initiative(text);
        default:
            return false;
    }
}

function directive(
    mode: CourseMode,
    s: State,
    topic: string,
    c: Command,
    helpText?: string
): Directive {
    const active = s.study ?? newStudy(courseFor(mode));
    const study = c.kind === "topic" ? newStudy(active.course) : active;
    const { tasks } = programmes[mode];
    const current = tasks[study.step];
    const requestFor = (task: Task) =>
        task.skill === "example" &&
        study.course.mode === "interview" &&
        study.course.difficulty === "challenging"
            ? task.ask + " Include a plausible constraint or trade-off in this question."
            : task.ask;
    const assistance = helpType(c);
    const text = c.kind === "answer" ? c.text : "";
    const hint = helpText ?? text;
    const query = assistance ? languageQuery(hint) : undefined;
    const word = query?.terms.length === 1 ? query.terms[0] : undefined;
    const sample = study.samples.at(-1)?.text;
    const eligible =
        c.kind === "answer" &&
        !assistance &&
        (!s.assisted ||
            current.skill === "recognize" ||
            current.skill === "request" ||
            current.skill === "clarify") &&
        fits(current.skill, text, s, study);
    return {
        topic,
        skill: current.skill,
        step: study.step,
        tries: study.tries,
        task: requestFor(current),
        eligible,
        next: eligible
            ? tasks[study.step + 1]
                ? requestFor(tasks[study.step + 1])
                : null
            : requestFor(current),
        ...(study.course.mode === "interview"
            ? {
                  format: study.course.format,
                  experience: study.course.experience,
                  difficulty: study.course.difficulty,
              }
            : {}),
        ...(assistance ? { assistance, word, query } : {}),
        ...(!eligible && !assistance && text && initiative(text) && mode !== "grammar"
            ? { initiative: true }
            : {}),
        ...(sample && !violatesAvoid(sample, s.memory?.avoid ?? [], false)
            ? { detail: sample }
            : {}),
        ...(mode === "grammar" && current.skill !== "recognize" && text && !assistance
            ? { focus: formIssue(text, topic) }
            : {}),
    };
}

export function acceptsSkill(p: Prompt, x: Proposal) {
    const d = p.study;
    const a = x.assessment;
    const r = a?.rubric;
    if (
        !d?.eligible ||
        !r ||
        r.understandable !== "yes" ||
        r.relevant !== "yes" ||
        r.needsClarification !== "no" ||
        !["relevant", "minor"].includes(a?.verdict ?? "")
    )
        return false;
    if (p.mode === "grammar" && (r.grammarCorrect !== "yes" || a?.verdict !== "relevant"))
        return false;
    return (
        d.skill === "recognize" ||
        d.skill === "request" ||
        d.skill === "clarify" ||
        r.independent === "yes"
    );
}

export function validateStudy(p: Prompt, x: Proposal) {
    const d = p.study;
    if (!d) return;
    const decline = (code: string, path = "speech"): never => {
        throw new Rejection("semantic", path, code);
    };
    if (x.boards.length) decline("course_material", "boards");
    if (
        p.command.kind === "answer" &&
        !d.assistance &&
        x.assessment?.verdict !== "unclear" &&
        !x.assessment?.rubric
    )
        decline("missing_rubric", "assessment.rubric");
    for (const [field, text] of [
        ["speech", x.speech],
        ["assessment.feedback", x.assessment?.feedback ?? ""],
    ]) {
        if (
            p.mode === "grammar" &&
            p.command.kind === "answer" &&
            !d.assistance &&
            (d.focus ||
                x.assessment?.rubric?.grammarCorrect === "no" ||
                ["minor", "blocking", "irrelevant", "unclear"].includes(
                    x.assessment?.verdict ?? ""
                )) &&
            /\b(?:that(?: is|['’]s| was) (?:correct|right)|(?:perfect|correct|excellent) (?:sentence|grammar|answer)|(?:did|used|said|wrote) (?:it|that) correctly|well done|no errors)\b/i.test(
                text
            )
        )
            decline("contradictory_feedback", field);
        if (
            /\b(?:you (?:are|were) (?:hired|rejected|unqualified|the best candidate)|you (?:got|passed|failed) (?:the |this )?(?:job|interview|test|exam)|mastered|full marks|perfect grammar|no mistakes|passed the lesson|your score|you scored)\b|вы приняты|ты принят|не подходи(?:те|шь)|без ошибок|зач[её]т/iu.test(
                text
            )
        )
            decline("unsupported_outcome", field);
    }
    if (d.format === "simulation") {
        if (x.action === "EXPLAIN" || d.assistance) decline("simulation_help", "action");
        if (
            /\b(?:(?:answer|sentence|grammar|wording) (?:was |is )?(?:correct|incorrect|wrong|right|perfect)|(?:a |the )?(?:grammar|grammatical|language|spelling) (?:error|mistake)|(?:correct|incorrect|perfect)(?=[!,.])|(?:give you|here is|some|my) feedback|(?:a|the|one) hint|try (?:again|saying)|you should|well done|(?:strong|good|great|excellent|wonderful|perfect|poor|bad|weak|clear|nice|impressive|fantastic|brilliant|solid) (?:answer|response|example|job|point|explanation|work)|(?:good|great|excellent|amazing|wonderful|fantastic|brilliant|nice|impressive)(?=[!,.])|that(?: is|['’]s| was) (?:right|wrong|good|excellent|great)|better answer|say instead|use the past|a better way|for example)\b|подсказ|исправ|правильн|ошибк|молодец/iu.test(
                x.speech
            )
        )
            decline("simulation_coaching");
    }
    if (d.assistance) {
        if (d.query?.terms.some((term) => !includesPhrase(x.speech, term))) decline("word_meaning");
        return;
    }
    const closing = p.final || (d.next === null && acceptsSkill(p, x));
    if ((x.speech.match(/\?/g)?.length ?? 0) > 1) decline("question_count");
    if (closing && x.speech.includes("?")) decline("closing_question");
    // A genuine learner instruction can be imperative ("Describe ...").
    // Require an explicit action and a complement; a greeting alone cannot advance.
    const instruction =
        /(?:^|[.!]\s+)(?:(?:now|please|next|first|then|instead|to (?:begin|start))[,! ]+)*(?:tell|describe|share|explain|give|show|identify|pick|choose|find|name|write|make|say|form|use|create|complete|repeat|try|ask|talk|walk|imagine|think|confirm|suggest|request|propose|compare|finish|introduce|summarize|outline|take|state|mention|provide|discuss|answer|recall|change|rewrite|build|put|start)\s+[\p{L}\d][^!?]{2,}/iu.test(
            x.speech
        );
    if (!closing && !x.speech.includes("?") && !instruction && x.action !== "EXPLAIN")
        decline("missing_task");
    if (closing && instruction) decline("closing_task");
    if (!/[a-z]{2}/i.test(x.speech) || /[а-яё]{2}/iu.test(x.speech)) decline("english_required");
}

function assess(next: State, p: Prompt, x: Proposal) {
    const d = p.study;
    if (!d || !next.study) return;
    const study =
        p.command.kind === "topic"
            ? newStudy(next.study.course, next.evidence.length)
            : structuredClone(next.study);
    next.study = study;
    // Keep the opening contrast and the five most recent tutor lines.
    // Prompt history is shorter and is intentionally not an evidence source.
    const shown = [...new Set([...(study.shown ?? []), x.speech])];
    study.shown = shown.length > 6 ? [shown[0], ...shown.slice(-5)] : shown;
    if (d.assistance) {
        study.helps++;
        return;
    }
    if (p.command.kind !== "answer") return;
    if (d.initiative) return;
    const evidence = next.evidence.at(-1);
    const source = evidence?.source?.kind;
    const independent = source === "independent" || source === "selfCorrection";
    const accepted =
        source &&
        (independent ||
            d.skill === "recognize" ||
            (source === "assisted" && ["request", "clarify"].includes(d.skill)));
    if (!evidence || evidence.answerId !== p.answerId || !accepted || !acceptsSkill(p, x)) {
        study.tries++;
        return;
    }
    evidence.completed = true;
    // The full line already passed Prose in restrict(). Clip only for display.
    study.samples.push({ answerId: p.answerId, skill: d.skill, text: Prose.parse(p.command.text) });
    study.tries = 0;
    study.step++;
}

function summary(s: State): string[] {
    const study = s.study;
    if (!study || study.course.mode === "speaking") return [];
    const programme = programmes[study.course.mode];
    const samples = study.samples.filter(
        (sample) => !violatesAvoid(sample.text, s.memory?.avoid ?? [], false)
    );
    const checked = s.evidence.filter((e) =>
        samples.some((sample) => sample.answerId === e.answerId)
    );
    const independent = checked.filter(
        (e) => e.source?.kind === "independent" && e.skill !== "recognize"
    ).length;
    const completed = programme.tasks.slice(0, study.step).map((t) => t.label);
    const example = samples.at(-1);
    const lines = [
        completed.length
            ? "Подтверждённые шаги — " + completed.join(", ") + "."
            : "Подтверждённых шагов пока нет.",
        "Самостоятельных применений — " +
            independent +
            ". Обращений за помощью — " +
            study.helps +
            ".",
    ];
    if (example) {
        const excerpt =
            example.text.length > 180 ? example.text.slice(0, 176).trimEnd() + "…" : example.text;
        const line = Prose.safeParse("Пример из занятия — «" + excerpt + "»");
        if (line.success) lines.push(line.data);
    }
    if (s.mode === "interview") {
        // A failed attempt can contain useful evidence about language. It can
        // never supply a completed step, a hiring decision, or a displayed sample.
        const attempts =
            study.evidenceFrom === undefined
                ? checked
                : s.evidence
                      .slice(study.evidenceFrom)
                      .filter(
                          (e) =>
                              e.source?.kind !== "repetition" &&
                              ["background", "example", "outcome"].includes(e.skill)
                      );
        const dimension = (key: "grammarCorrect" | "vocabularyCorrect", label: string) => {
            const reviewed = attempts.filter((e) => ["yes", "no"].includes(e.rubric?.[key] ?? ""));
            const review = reviewed.filter((e) => e.rubric?.[key] === "no").length;
            return !reviewed.length
                ? label + " отдельно не оценивалась."
                : label +
                      " — проверено " +
                      reviewed.length +
                      " из " +
                      attempts.length +
                      ". " +
                      (review ? "Ответов с замечаниями — " + review + "." : "Замечаний нет.");
        };
        if (attempts.length) {
            lines.push(
                "Понятных примеров — " +
                    checked.length +
                    ". Естественность отдельно не оценивалась.",
                dimension("grammarCorrect", "Грамматика"),
                dimension("vocabularyCorrect", "Лексика")
            );
        } else lines.push("Для разбора языка и структуры ответов недостаточно данных.");
    }
    const nextTask = programme.tasks[study.step];
    lines.push(
        nextTask
            ? nextTask.tip
            : s.mode === "grammar"
              ? "Примени форму в вопросе или отрицании на другую тему."
              : s.mode === "interview"
                ? "Повтори свой пример короче, сохрани действие и результат."
                : "Попробуй договориться о том же с другим собеседником."
    );
    return lines;
}

export function strategyFor(mode: Mode): Strategy {
    if (mode === "speaking") return speaking();
    const programme = programmes[mode];
    return {
        mode,
        goal: programme.goal,
        opening: programme.opening,
        plan: (s, t, c, h) => directive(mode, s, t, c, h),
        restrict(s, c) {
            const text = c.kind === "answer" ? c.text : "";
            if (
                inSimulation(s) &&
                (helpType(c) ||
                    uncertainty.test(text) ||
                    /^(?:(?:can|could|would) you |please )?(?:help(?: me)?|(?:give|show) me (?:an? )?(?:hint|example|sample|answer)|what should i say|how (?:can|should) i answer|explain|приведи пример|покажи пример|дай подсказку)(?:[.!?, ]|$)/iu.test(
                        text
                    ))
            )
                return "В симуляции подсказки недоступны. Ответь своими словами или заверши интервью.";
            if (
                c.kind === "answer" &&
                !helpType(c) &&
                ((nonAnswer(text) &&
                    !(mode === "grammar" && s.study?.step === 0 && fromTask(text, s))) ||
                    !Prose.safeParse(text).success)
            )
                return "Перефразируй ответ своими словами.";
            if (
                c.kind === "answer" &&
                s.mode === "general" &&
                s.study?.step === 2 &&
                !helpType(c)
            ) {
                const conflict = confirmationConflict(s.previousSpeech, text);
                if (conflict === "amount")
                    return "Число отличается от предложенного. Проверь его или явно предложи другое условие.";
                if (conflict === "day")
                    return "День отличается от предложенного. Уточни его или предложи перенос.";
            }
            if (c.kind === "answer" && topicRequest(text, s.topic).switchTopic)
                return "Выбери другую тему отдельным действием.";
            if (inSimulation(s) && c.kind === "topic" && s.topic)
                return "Для другой должности начни новое интервью.";
        },
        allow(command) {
            if (command.kind === "topic") return ["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE"];
            if (command.kind === "help") return ["EXPLAIN"];
            if (command.kind === "answer")
                return helpType(command)
                    ? ["EXPLAIN", "FINISH_LESSON"]
                    : ["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE", "FINISH_LESSON"];
            return [];
        },
        present(_x, review) {
            return { boards: [], review };
        },
        check: validateStudy,
        complete: (s) => s.study?.step === programme.tasks.length,
        assess,
        summary,
    };
}
