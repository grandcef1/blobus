import { Course, Prose, type Command, type CourseInput, type Mode } from "./public.ts";
import type { Directive, Prompt, Proposal, Skill, State, Strategy, Study } from "./internal.ts";
import { learningPath, recall, roleExchange, type Checkpoint } from "./practice-course.ts";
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
export function newStudy(course: Course, evidenceFrom = 0, extended = false): Study {
    return {
        version: 1,
        ...(extended ? { extended: true as const } : {}),
        course,
        step: 0,
        tries: 0,
        helps: 0,
        samples: [],
        ...(course.mode === "interview" ? { evidenceFrom } : {}),
    };
}

type CourseMode = Exclude<Mode, "speaking">;
type Task = Checkpoint;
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
                criterion:
                    "Makes a concrete request or proposal in this situation. A short elliptical request is valid when clear from the prior turn.",
                ask: "Start a practical exchange about the chosen situation. Be the other person. Invite the learner to make a concrete request or proposal.",
                label: "Просьба или предложение",
                tip: "Сформулируй, что тебе нужно, и добавь одну важную деталь.",
            },
            {
                skill: "clarify",
                criterion:
                    "Actually asks about a missing term of this arrangement. An indirect or very short question counts. Do not require the answer.",
                ask: "Acknowledge their request in character. Ask an open question about what THEY want to check. Leave a detail open. Do not ask them to choose, agree, or answer a yes or no question.",
                label: "Уточнение",
                tip: "Задай собеседнику один вопрос о недостающей детали.",
            },
            {
                skill: "confirm",
                criterion:
                    "Accepts or negotiates the changed term in context. A bare acknowledgement is insufficient.",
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
                criterion:
                    "Picks the target expression in the correct example from the contrast. A short exact selection is enough.",
                ask: "Show two short contrasting sentences, only one with the target form. Ask which exact word or phrase uses the target. Focus on the form, avoid guessing timing or intent. Do not identify the answer. No letter or number labels.",
                label: "Узнавание формы",
                tip: "Найди в двух примерах слово, которое выражает нужную форму.",
            },
            {
                skill: "produce",
                criterion:
                    "Uses the target form accurately in an original, meaningful complete utterance.",
                ask: "Ask for one original sentence using the target, with a personally chosen detail. No example to copy.",
                label: "Своя фраза",
                tip: "Составь свою полную фразу с этой формой, без образца.",
            },
            {
                skill: "transfer",
                criterion:
                    "Uses the target form in a new situation with a genuinely different action, subject or detail. Changing only a time marker is insufficient.",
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
                criterion:
                    "Gives motivation or experience linked to this specific role, including transferable skills.",
                ask: "Ask only about experience or motivation for this role. No specific incident, problem to solve, result, or identifying details yet.",
                label: "Опыт или мотивация",
                tip: "Свяжи навык или интерес с выбранной должностью.",
            },
            {
                skill: "example",
                criterion:
                    "Describes the candidate’s own action on a particular occasion, not only what the group did.",
                ask: "Ask what they personally did in a specific situation. If they mentioned one already, ask how they did it. A study or personal project is enough. Do not ask for the result yet.",
                label: "Пример и действие",
                tip: "Опиши конкретную задачу и своё действие в ней.",
            },
            {
                skill: "outcome",
                criterion:
                    "States a specific change, observation or lesson connected to the previous action. No number is required.",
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
// The simulator can read local prompts here. Live messages carry only the
// goal, criterion and confirmed context, never a sample tutor turn.
export function practiceTask(mode: CourseMode, index: number) {
    return learningPath(mode, programmes[mode].tasks, { extended: true })[index];
}
export function currentTask(s: State) {
    if (!s.study || s.mode === "speaking" || s.phase === "Closed" || !s.topic || inSimulation(s))
        return;
    const path = learningPath(s.mode, programmes[s.mode].tasks, s.study);
    const label = path[s.study.step]?.label;
    return s.study.extended && label ? s.study.step + 1 + "/" + path.length + " · " + label : label;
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
// A grammar contrast is lesson material, not an instruction or an answer key.
// Keep it available while the learner asks for help. Spans from a question,
// hint or previous exercise cannot fulfil this recognition task.
function examplesOf(speech: string): string[] {
    const parts = speech.trim().split(/(?<=[.!?])\s+/);
    if (!parts.at(-1)?.endsWith("?")) return [];
    const pair = parts.slice(-3, -1);
    return pair.length === 2 &&
        pair.every((line) => tokens(line).length >= 2) &&
        words(pair[0]) !== words(pair[1])
        ? pair
        : [];
}
function quotedTarget(topic: string) {
    return topic.match(/(?:^|\s)["“«‘']([a-z][a-z'’ -]{0,62})["”»’'](?=\s|$)/i)?.[1];
}
function contrastFits(speech: string, topic: string) {
    const pair = examplesOf(speech);
    const literal = quotedTarget(topic);
    return (
        pair.length === 2 &&
        (!literal || pair.filter((line) => includesPhrase(line, literal)).length === 1)
    );
}
function fromTask(text: string, s: State) {
    const sample = selectedForm(text);
    if (s.study?.extended && s.study.contrast)
        return s.study.contrast.some((line) => includesPhrase(line, sample));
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
// In a transfer exercise, changing only a time adjunct repeats the same
// event. Different agents and objects remain available to semantic review.
function eventCore(text: string) {
    return words(text)
        .replace(
            /\b(?:(?:last|next|this|every|on|in|at|each) )?(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|day|week(?:end)?|month|year|morning|evening|afternoon|night|today|yesterday|tomorrow|recently|\d+(?: (?:am|pm))?)\b/g,
            " "
        )
        .replace(/\s+/g, " ")
        .trim();
}

function fits(skill: Skill, text: string, s: State, study: Study) {
    if (skill === "recognize") return fromTask(text, s);
    if (study.extended && skill === "transfer" && study.step === 2) {
        const previous = study.samples.at(-1);
        if (previous && eventCore(previous.text) === eventCore(text)) return false;
    }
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
    const study = c.kind === "topic" ? newStudy(active.course, 0, active.extended) : active;
    const tasks = learningPath(mode, programmes[mode].tasks, study);
    const current = tasks[study.step];
    if (!current) throw new Error("INVALID_STUDY_STEP");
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
        ...(study.extended
            ? {
                  practice: {
                      criterion: current.criterion,
                      ...(current.skill === "recognize" &&
                      study.contrast?.every(
                          (line) => !violatesAvoid(line, s.memory?.avoid ?? [], false)
                      )
                          ? { contrast: study.contrast }
                          : {}),
                      recall: recall(study, s.memory?.avoid ?? []),
                      total: tasks.length,
                      ...(mode === "general"
                          ? { exchange: roleExchange(study, s.memory?.avoid ?? []) }
                          : {}),
                  },
              }
            : {}),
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
    if (
        d.practice &&
        d.skill === "recognize" &&
        !d.assistance &&
        (p.command.kind === "topic" || (!acceptsSkill(p, x) && examplesOf(x.speech).length)) &&
        !contrastFits(x.speech, p.topic)
    )
        decline("missing_contrast");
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
            ? newStudy(next.study.course, next.evidence.length, next.study.extended)
            : structuredClone(next.study);
    next.study = study;
    // Keep the opening contrast and recent tutor lines for copy checks.
    // Prompt history is shorter and is intentionally not an evidence source.
    const shown = [...new Set([...(study.shown ?? []), x.speech])];
    const keep = study.extended ? 16 : 6;
    study.shown = shown.length > keep ? [shown[0], ...shown.slice(1 - keep)] : shown;
    if (d.assistance) {
        study.helps++;
        return;
    }
    if (
        study.extended &&
        d.skill === "recognize" &&
        !acceptsSkill(p, x) &&
        contrastFits(x.speech, p.topic)
    ) {
        const [left, right] = examplesOf(x.speech);
        study.contrast = [left, right];
    }
    if (p.command.kind !== "answer") return;
    if (d.initiative) return;
    const text = p.command.text;
    const evidence = next.evidence.at(-1);
    const source = evidence?.source?.kind;
    const independent = source === "independent" || source === "selfCorrection";
    const accepted =
        source &&
        (independent ||
            d.skill === "recognize" ||
            (source === "assisted" && ["request", "clarify"].includes(d.skill)));
    if (!evidence || evidence.answerId !== p.answerId || !accepted || !acceptsSkill(p, x)) {
        if (study.extended && p.mode === "grammar" && d.skill !== "recognize") {
            // A learner can repeat a displayed correction. Retain the verified
            // edit in the recap without completing the independent task.
            if (
                study.revising &&
                !study.revision &&
                source === "repetition" &&
                evidence?.answerId === p.answerId &&
                evidence.rubric?.grammarCorrect === "yes" &&
                next.review.some(
                    (edit) => edit.quote === study.revising && edit.suggestion === text
                )
            )
                study.revision = { before: study.revising, after: text };
            if (
                evidence?.answerId === p.answerId &&
                evidence.rubric?.grammarCorrect === "no" &&
                evidence.source?.kind === "independent" &&
                p.command.text.length <= 150
            )
                study.revising = p.command.text;
            else delete study.revising;
        }
        study.tries++;
        return;
    }
    // Show an actual before/after pair only on a closely related, independent
    // rewrite which passed the target check. Do not retain raw model feedback.
    if (
        study.revising &&
        !study.revision &&
        source === "independent" &&
        d.practice &&
        p.mode === "grammar" &&
        p.command.text.length <= 150 &&
        words(study.revising) !== words(p.command.text)
    ) {
        const before = content(study.revising);
        const after = new Set(content(p.command.text));
        const retained = new Set(before.filter((term) => after.has(term)));
        if (retained.size >= 2 && 2 * retained.size >= Math.max(before.length, after.size))
            study.revision = { before: study.revising, after: p.command.text };
    }
    delete study.revising;
    evidence.completed = true;
    // The full line already passed Prose in restrict(). Clip only for display.
    study.samples.push({
        answerId: p.answerId,
        skill: d.skill,
        text: Prose.parse(p.command.text),
        ...(study.extended ? { attempts: study.tries + 1 } : {}),
        ...(study.extended && p.mode === "general" ? { reply: x.speech } : {}),
    });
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
    const path = learningPath(study.course.mode, programme.tasks, study);
    const completed = path.slice(0, study.step).map((t) => t.label);
    const example = samples.at(-1);
    const introduction = study.extended
        ? "Выполнено шагов — " +
          study.step +
          " из " +
          path.length +
          "." +
          (study.step ? " Последний шаг — «" + completed.at(-1) + "»." : "")
        : completed.length
          ? "Подтверждённые шаги — " + completed.join(", ") + "."
          : "Подтверждённых шагов пока нет.";
    const lines = [
        introduction,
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
    if (
        s.mode === "grammar" &&
        study.revision &&
        [study.revision.before, study.revision.after].every(
            (line) => !violatesAvoid(line, s.memory?.avoid ?? [], false)
        )
    ) {
        const line = Prose.safeParse(
            "Сначала — «" +
                study.revision.before +
                "». После правки — «" +
                study.revision.after +
                "»."
        );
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
    const nextTask = path[study.step];
    const review =
        study.extended && !nextTask
            ? study.samples.findIndex(
                  (sample) =>
                      samples.includes(sample) &&
                      ((sample.attempts ?? 1) > 1 ||
                          checked.find((e) => e.answerId === sample.answerId)?.source?.kind ===
                              "assisted")
              )
            : -1;
    lines.push(
        nextTask
            ? nextTask.tip
            : review >= 0
              ? "Для повторения — «" + path[review].label + "». " + path[review].tip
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
        complete: (s) => s.study?.step === learningPath(mode, programme.tasks, s.study).length,
        assess,
        summary,
    };
}
