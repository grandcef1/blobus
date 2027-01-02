import {
    confirmedExamples,
    conversationNextStep,
    openingFor,
    studyNextStep,
    summaryFacts,
} from "./classroom-summary.ts";
import { conversationalFocus, conversationMoves } from "./practice-course.ts";
import { clarifyInput } from "./dialogue.ts";
import { includesPhrase, words } from "./evidence.ts";
import { Rejection } from "./validation.ts";
import { retrySlot } from "./retry-slot.ts";
import {
    checkPractice,
    verifiedEdit,
    content,
    evidenceKey,
    answersQuestion,
    focusFor,
    formRevision,
    initiative,
    nonAnswer,
    questionPart,
    triesForm,
    repaired,
    type Focus,
} from "./practice-language.ts";
import { planTurn, resolveTurn, setup } from "./engine.ts";
import { courseFor, currentTask, inSimulation, strategyFor, newStudy } from "./practice-modes.ts";
import { guard } from "./safety.ts";
import { restrictions } from "./coaching.ts";
import { violatesAvoid } from "./safety.ts";
import {
    finalContribution,
    isFinish,
    helpType,
    learningPart,
    topicRequest,
    languageQuery,
    repeatsQuestion,
} from "./intents.ts";
import { prepare, type Options } from "./context.ts";
import { Result, Prose, type CourseInput } from "./public.ts";
import type { Model, Prompt, Proposal, State } from "./internal.ts";
import type { Action, View } from "./cafe-public.ts";
import {
    correctionOnStage,
    dismissExercise,
    exerciseStep,
    rememberShown,
    teach,
    trainingView,
    type Training,
} from "./practice-training.ts";

type Turn = {
    request: Prompt & Pick<Options, "tutor" | "level">;
    state: State;
    history: NonNullable<Options["history"]>;
    prepared: ReturnType<typeof prepare>;
};
export interface PracticeTransport {
    autoCorrection?: boolean;
    profile?: Pick<Options, "tutor" | "level" | "ui" | "explain">;
    live?: boolean;
    model?: "z-ai/glm-4.7" | "z-ai/glm-5.3";
    topicIssue?: (course: ReturnType<typeof courseFor>, topic: string) => string | undefined;
    generate: (turn: Turn) => Promise<ReturnType<Model> | null>;
    rejected?: (error: unknown, raw: string) => void;
}
// Validate a quoted target expression with the same alphabet, length and
// safety policy as an unquoted title. Keep quotes as an explicit teaching cue.
const topicOK = (t: string, grammar = false) =>
    t.length <= 80 &&
    /^(?=[\p{Script=Latin}\p{M}\d ,.'’-]{1,80}$)(?=.*\p{Script=Latin})[\p{Script=Latin}\d]/u.test(
        grammar
            ? t.replace(
                  /^(?:"([^"]+)"|“([^”]+)”|«([^»]+)»|‘([^’]+)’|'([^']+)')(?=\s|$)/u,
                  "$1$2$3$4$5"
              )
            : t
    ) &&
    Prose.safeParse(t).success &&
    !guard(t, "ru", true);
function topicName(text: string) {
    return text
        .normalize("NFKC")
        .replace(/\bC\+\+(?!\+)/giu, "C plus plus")
        .replace(/\bC#(?=\s|$)/giu, "C sharp")
        .replace(/\b([A-Z]{2,6})\/([A-Z]{2,6})\b/g, "$1 and $2")
        .replace(/\s+&\s+/g, " and ")
        .replace(/[.?!]+$/, "")
        .trim();
}
// ARCHITECT: One lesson for the local server and the in-tab preview. Only
// the server adapter can construct a network request or spend a budget.
export async function practiceLesson(
    start: string,
    provider: PracticeTransport,
    selection: CourseInput = "speaking",
    length: "drill" | "lesson" = "drill"
) {
    const live = provider.live;
    const { level, tutor, ui, explain } = provider.profile ?? {
        level: "A2",
        tutor: "miya",
        ui: "ru",
        explain: "ru",
    };
    const full = length === "lesson";
    const maxCalls = full ? (live ? 25 : 48) : live ? 17 : 24;
    const course = courseFor(selection);
    const strategy = strategyFor(course.mode);
    const opening = openingFor(course.mode, ui);
    const free = course.mode === "speaking";
    let state = setup(free ? maxCalls : maxCalls - 1, 1, course);
    if (full && state.study) state.study.extended = true;
    const classroom = full && (live || provider.autoCorrection !== undefined);
    const correct = classroom && provider.autoCorrection !== false && !inSimulation(state);
    let training: Training = { results: [], shown: [] };
    let checked = false;
    let topic = "",
        question = "",
        intent = "open",
        independent = 0,
        questions = 0,
        credits = 0,
        helps = 0,
        attempts = 0;
    let contributions = 0;
    let detail = "",
        resume = "",
        corrections = 0,
        assisted = 0,
        practised = false;
    let pending: Focus | undefined,
        reviewForm: { before: string; clue: string } | undefined,
        repair: { before: string; after: string; issue: string } | undefined,
        retryCode: string | undefined;
    const facts: string[] = [];
    // Preserve the question that licenses an elliptical answer. Keep these
    // scoped to this topic and independent from the short transport history.
    const exchanges: { question: string; answer: string }[] = [];
    const priorExchanges = (text: string) => {
        const terms = new Set(content(text));
        const recent = exchanges.toReversed();
        const rank = (entry: (typeof exchanges)[number]) =>
            content(entry.answer).filter((w) => terms.has(w)).length;
        return recent
            .sort((a, b) => rank(b) - rank(a))
            .filter(({ answer, question }) => answer.length <= 190 && question.length <= 180)
            .slice(0, 4);
    };
    let example = "",
        assistedExample = "",
        struggles = 0;
    const history: NonNullable<Options["history"]> = [];
    const seen = new Set<string>();
    function view(speech: string, accepted: boolean, result?: Result): View {
        const closed = state.phase === "Closed";
        const correction = !closed && accepted && correctionOnStage(training);
        const board = result?.stage.boards.find((b) => b.kind === "LessonSummary");
        const speakingTip = repair
            ? repair.issue === "open form"
                ? "Составь ещё одну фразу с исправленной формой в другой ситуации."
                : repair.issue === "past time"
                  ? "Расскажи ещё об одном событии вчера. Поставь глагол в прошедшее время."
                  : "Расскажи ещё об одной привычке. Проверь окончание глагола после he или she."
            : reviewForm
              ? "Попробуй ещё раз исправить фразу «" + reviewForm.before + "»."
              : pending
                ? "Попробуй ещё раз изменить глагол в своей фразе «" + pending.text + "»."
                : questions && !credits
                  ? "После своего вопроса добавь один факт о себе и объясни его."
                  : !example
                    ? "Попробуй назвать действие и объяснить свой выбор."
                    : /\bbecause\b/i.test(example)
                      ? "Добавь к своей мысли конкретный пример с for example."
                      : "Добавь к своей мысли причину с because.";
        const nextStep =
            closed && topic
                ? state.study
                    ? studyNextStep(state, ui)
                    : conversationNextStep(ui, speakingTip)
                : undefined;
        const localized =
            closed && ui !== "ru"
                ? summaryFacts(state, ui, independent, helps, assisted, nextStep)
                : undefined;
        const summary =
            localized ??
            (state.study
                ? board?.facts
                : closed
                  ? [
                        "Самостоятельных реплик — " +
                            independent +
                            ". Из них своих вопросов — " +
                            questions +
                            ". По теме задания — " +
                            credits +
                            ". Ответов после помощи — " +
                            assisted +
                            ". Обращений за помощью — " +
                            helps +
                            ". Самостоятельных исправлений — " +
                            corrections +
                            ".",
                        repair
                            ? "Было «" +
                              repair.before +
                              "». После твоей правки «" +
                              repair.after +
                              "»."
                            : example
                              ? "Самостоятельная реплика — «" + example + "»."
                              : assistedExample
                                ? "После помощи ты написал «" + assistedExample + "»."
                                : "Недостаточно данных для оценки самостоятельной речи.",
                        speakingTip,
                    ]
                  : undefined);
        if (result && localized) {
            result = {
                ...result,
                stage: {
                    ...result.stage,
                    boards: result.stage.boards.map((b) =>
                        b.kind === "LessonSummary" ? { ...b, facts: localized } : b
                    ),
                },
            };
        }
        return {
            ...trainingView(training),
            ...(closed
                ? {
                      nextStep,
                      examples: confirmedExamples(state, ui, example, assistedExample, repair),
                  }
                : {}),
            tutor,
            practice: {
                course,
                task: currentTask(state),
                topic,
                question,
                independent: !closed && inSimulation(state) ? 0 : independent,
                credits: !closed && inSimulation(state) ? 0 : credits,
                helps,
                accepted,
                attempts,
                corrections,
                assisted,
                resume: closed ? "" : resume,
                mode: live ? "live" : "simulation",
                ...(live ? { model: provider.model ?? "z-ai/glm-4.7" } : {}),
            },
            facts: summary,
            result: Result.parse(
                correction
                    ? {
                          v: 2,
                          mode: state.mode,
                          phase: state.phase,
                          speech,
                          feedback: null,
                          stage: { v: 2, boards: [correction] },
                      }
                    : result
                      ? { ...result, speech, feedback: null }
                      : {
                            v: 2,
                            mode: state.mode,
                            phase: state.phase,
                            speech,
                            feedback: null,
                            stage: { v: 2, boards: [] },
                        }
            ),
        };
    }
    const closingMessage = {
        ru: ["Спасибо за занятие.", "Занятие завершено."],
        en: ["Thanks for practising.", "The lesson is complete."],
        es: ["Gracias por practicar.", "La clase ha terminado."],
    }[ui];
    function finish(limit = false, reaction = "") {
        dismissExercise(training);
        const end = limit
            ? planTurn(
                  { ...state, requestLimit: state.usage.requests },
                  { v: 2, kind: "help", request: "scaffold" }
              ).next()
            : planTurn(state, { v: 2, kind: "finish" }).next();
        if (!end.done) throw Error("EXIT");
        state = end.value.state;
        question = "";
        const result = end.value.result;

        return view(reaction || closingMessage[Number(limit)], true, result);
    }
    async function act(action: Action): Promise<View> {
        if (state.phase === "Closed") throw Error("LESSON_CLOSED");
        checked = false;
        if (action.kind === "exercise") {
            exerciseStep(training, action);
            return view(state.previousSpeech, true);
        }
        if (action.kind !== "answer" && action.kind !== "help") throw Error("ACTION");
        if (
            action.kind === "help" &&
            (action.request ?? "scaffold") !== "scaffold" &&
            (!topic || free || (action.request === "translate" && explain === "en"))
        )
            throw Error("ACTION");
        const raw = action.kind === "answer" ? action.text.trim().replace(/\s+/gu, " ") : "";
        const input = !topic && !isFinish(raw) ? topicName(raw) : raw;
        if (isFinish(input)) return finish();
        const reject = (message = "Не удалось разобрать фразу. Попробуй сказать иначе.") =>
            view(message, false);
        const blockedInput = guard(input, explain, false, state.memory?.avoid);
        if (blockedInput) return reject(blockedInput);
        if (action.kind === "answer" && !Prose.safeParse(input).success) return reject();
        const contribution = topic ? finalContribution(input) : undefined;
        const ends = !!contribution;
        const text = contribution ?? input;
        const requestTopic = topicRequest(text, topic);
        const target = requestTopic.requested
            ? topicName(requestTopic.requested)
            : topic
              ? null
              : text;
        if (topic && requestTopic.switchTopic) {
            if (inSimulation(state))
                return reject("Для другой должности заверши интервью и начни новое.");
            const preference = restrictions(state, text);
            dismissExercise(training);
            delete training.lastSkill;
            delete training.pendingSkill;
            training.shown = training.shown.filter(
                (line) => !violatesAvoid(line, preference.memory.avoid, false)
            );
            // A declined subject must disappear even if the next generation fails.
            const nextPrompt = free
                ? "О чём поговорим вместо этого? Напиши новую тему по-английски."
                : opening;
            state = {
                ...state,
                memory: preference.memory,
                review: [],
                topic: null,
                last: null,
                previousSpeech: nextPrompt,
                ...(state.study ? { study: newStudy(course, state.evidence.length, full) } : {}),
            };
            delete state.example;
            delete state.assisted;
            delete state.shown;
            for (const line of [example, assistedExample, repair?.before, repair?.after]) {
                if (line && violatesAvoid(line, preference.memory.avoid, false)) {
                    if (line === example) example = "";
                    if (line === assistedExample) assistedExample = "";
                    if (repair && (line === repair.before || line === repair.after))
                        repair = undefined;
                }
            }
            if (!free) independent = credits = helps = assisted = 0;
            contributions = 0;
            facts.length = history.length = exchanges.length = 0;
            pending = undefined;
            reviewForm = undefined;
            practised = false;
            intent = "open";
            struggles = 0;
            topic = detail = question = resume = "";
            if (!target || guard(target, explain, true, preference.memory.avoid))
                return view(nextPrompt, true);
        }
        const query = !target ? languageQuery(text) : undefined;
        const word = query?.terms.length === 1 ? query.terms[0] : undefined;
        const repeat = repeatsQuestion({ v: 2, kind: "answer", source: "text", text });
        if (topic && repeat && !free) {
            const blocked = guard(state.previousSpeech, explain, true, state.memory?.avoid);
            if (blocked) return reject(blocked);
            resume = "";
            dismissExercise(training);
            return view(state.previousSpeech, true);
        }
        const stuck =
            /^(?:(?:can|could|would) you |please )?(?:help(?: me)?|give me a hint|подскажи|помоги мне)[.?!]*$/iu.test(
                text
            ) ||
            /^(?:idk|maybe|not sure|i am not sure|i['’]m not sure|huh|i don['’]?t (?:know|underst[ae]nd)(?: (?:it|this|that|what to say|the question))?|help|i refuse|i prefer not|skip|no thanks|i(?: would|['’]d) rather not|i don['’]?t want to|не знаю|не понимаю|помоги)[ .,!?\u2026]*$/iu.test(
                text
            );
        if (free && action.kind === "answer" && !query && !target && nonAnswer(text))
            return reject();
        if (
            target &&
            (repeat ||
                stuck ||
                !topicOK(target, course.mode === "grammar") ||
                nonAnswer(target) ||
                (!requestTopic.requested && languageQuery(text)))
        )
            return reject(
                free
                    ? "Напиши тему по-английски, например любимое занятие."
                    : state.topic
                      ? "Напиши новую тему по-английски."
                      : opening
            );
        if (!topic && !target) return reject();
        if (target && !live) {
            const issue = provider.topicIssue?.(course, target);
            if (issue) return reject(issue);
        }
        const aid =
            action.kind === "help" || helpType({ v: 2, kind: "answer", source: "text", text });
        const ambiguous =
            !target && !aid && !repeat && !stuck && clarifyInput(text, question, explain);
        const support = !target && !!(query || repeat || stuck || aid || ambiguous);
        const ask = free && !target && !support && initiative(text);
        const split =
            free && !target && !support
                ? learningPart({ v: 2, kind: "answer", source: "text", text })
                : undefined;
        // A management question can accompany a genuine answer. Keep it
        // visible to the tutor, but never count it as part of learner evidence.
        const learner = split?.mixed && split.practice ? split.practice : text;
        if (classroom && !support && !target) rememberShown(training, state, learner);
        const wrap =
            free &&
            full &&
            !state.assisted &&
            !/[а-яё]/iu.test(text) &&
            !history.some((h) => h.role === "tutor" && includesPhrase(h.text, text)) &&
            !ends &&
            !ask &&
            !support &&
            !target &&
            !pending &&
            !reviewForm &&
            contributions >= conversationMoves.length &&
            !!evidenceKey(text) &&
            !seen.has(evidenceKey(text)) &&
            answersQuestion(text, question);
        const closing = !support && !target && (wrap || ends || attempts + 1 >= maxCalls);
        const nextTopic = target || topic;
        const command = target
            ? { v: 2, kind: "topic", topic: target }
            : support
              ? {
                    v: 2,
                    kind: "help",
                    request:
                        action.kind === "help"
                            ? (action.request ?? "scaffold")
                            : query
                              ? "explain"
                              : !free && aid === "translate"
                                ? "translate"
                                : !free && aid === "simplify"
                                  ? "rephrase"
                                  : "scaffold",
                }
              : { v: 2, kind: "answer", text };
        const trying = !!pending && !target && !support && !ask;
        const revising = !!(
            free &&
            reviewForm &&
            !target &&
            !support &&
            !ask &&
            formRevision(reviewForm.before, text, reviewForm.clue)
        );
        const confirmRevision = ({ assessment: a }: Pick<Proposal, "assessment">) =>
            verifiedEdit(a, fixed) ? ("selfCorrection" as const) : undefined;
        const fixed = !!(trying && pending && repaired(pending, text));
        const needsModel = trying && pending && !fixed && triesForm(pending, text);
        const focus = trying
            ? pending
            : !classroom && free && !support && !target && !ask && !closing && !practised
              ? (focusFor(text) ??
                (full && !initiative(text)
                    ? focusFor(text.split(/(?<=[.!])\s+/).at(-1) ?? "")
                    : undefined))
              : undefined;
        function intentForTurn() {
            if (target) return "open";
            if (query) return word ? "word" : "language";
            if (repeat) return "repeat";
            if (support) {
                if (struggles) return "simplify";
                return action.kind === "help" ? "scaffold" : "help";
            }
            if (closing) return "close";
            if (ask) return "initiative";
            if (fixed) return "repaired";
            if (revising) return "revision";
            if (needsModel) return "model";
            return focus && !trying ? "notice" : "develop";
        }
        const nextIntent = intentForTurn();
        const allowed = support ? ["EXPLAIN"] : ["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE"];
        const goal = free
            ? "FREE_PRACTICE_A2 " +
              JSON.stringify({
                  topic: nextTopic,
                  intent: nextIntent,
                  lastIntent: intent,
                  ...(full && nextIntent === "develop"
                      ? { conversation: conversationalFocus(contributions, struggles) }
                      : {}),
                  question: target ? "" : question,
                  word,
                  query,
                  allowed,
                  ...(support && !query && !repeat && text ? { difficulty: text } : {}),
                  ...(revising && reviewForm ? { revising: reviewForm.before } : {}),
                  ...(fixed && pending ? { revising: pending.text } : {}),
                  ...(!classroom && nextIntent === "develop" && !practised && !state.assisted
                      ? { canCoach: true }
                      : {}),
                  ...(nextIntent === "notice" && focus
                      ? { focus: { subject: focus.subject, verb: focus.verb, issue: focus.issue } }
                      : {}),
                  ...(needsModel && focus
                      ? {
                            model: focus.expected
                                .replace(/^./, (c) => c.toUpperCase())
                                .replace(/\bi\b/g, "I"),
                        }
                      : {}),
                  ...(closing ? { closing: true } : {}),
                  ...(wrap ? { recap: true } : {}),
                  ...(retryCode ? { retry: retryCode } : {}),
                  ...(!target && detail ? { detail } : {}),
                  ...(!target && !support && exchanges.length
                      ? { answered: priorExchanges(text) }
                      : {}),
              })
            : "";
        const recent = history.slice(-4);
        if (detail && !target && !recent.some((h) => h.role === "student" && h.text === detail)) {
            if (recent.length === 4) recent.shift();
            recent.unshift({ role: "student", text: detail });
        }
        // ARCHITECT: Ground personal assertions only in accepted student turns, never
        // in a question from the tutor, a glossary request or a quoted prompt.
        const sources = target
            ? []
            : [...facts, ...(!support && (!ask || split?.mixed) ? [learner] : [])];
        let assessment: Proposal["assessment"];
        const retry = retryCode;
        retryCode = undefined;
        // Only the engine may close a lesson. A model cannot shorten the
        // session by emitting a final action, and help never advances it.
        const recapAccepted = (a: Proposal["assessment"]) => {
            const r = a?.rubric;
            return (
                r?.understandable === "yes" &&
                r.independent === "yes" &&
                r.relevant === "yes" &&
                r.needsClarification === "no" &&
                ["relevant", "minor"].includes(a?.verdict ?? "")
            );
        };
        const activeStrategy = wrap
            ? {
                  ...strategy,
                  complete: (next: State) =>
                      next.evidence.at(-1)?.source?.kind === "independent" &&
                      recapAccepted(assessment),
              }
            : retry && full && strategy.plan
              ? {
                    ...strategy,
                    plan: (...args: Parameters<NonNullable<typeof strategy.plan>>) => {
                        const directive = strategy.plan!(...args);
                        if (directive.practice) directive.practice.retry = retry;
                        return directive;
                    },
                }
              : strategy;
        const plan = planTurn(state, command, activeStrategy, {
            live: true,
            locale: explain,
            level,
            repair: needsModel ? "assisted" : fixed || revising ? confirmRevision : undefined,
            rejected(error, raw) {
                if (error instanceof Rejection && error.message === "semantic")
                    retryCode = error.code;
                provider.rejected?.(error, raw);
            },
            goalFor: free ? () => goal : undefined,
            helpText: support ? text : undefined,
            endAfterAnswer: ends,
            checkTurn(p) {
                assessment = p.assessment;
                if (!free) return;
                if (query?.terms.some((term) => !includesPhrase(p.speech, term)))
                    throw new Rejection("semantic", "speech", "word_meaning");
                // One-off exercises may deliberately reuse an open question.
                // In a conversation, seek a fresh detail after an answered prompt.
                const followUp = questionPart(p.speech);
                if (
                    full &&
                    nextIntent === "develop" &&
                    followUp &&
                    (words(followUp) === words(question) ||
                        exchanges.some((e) => words(e.question) === words(followUp))) &&
                    p.assessment?.rubric?.relevant === "yes"
                ) {
                    throw new Rejection("semantic", "speech", "repeated_question");
                }
                checkPractice(p, {
                    topic: nextTopic,
                    question,
                    text,
                    sources,
                    answered: target ? [] : exchanges,
                    intent: nextIntent,
                    word,
                    focus: support ? pending : focus,
                    support,
                    closing: closing && (!wrap || recapAccepted(p.assessment)),
                    initiative: ask,
                    recalling: split?.control === "memory",
                });
            },
        });
        const first = plan.next();
        if (first.done) {
            if (first.value.state.phase === "Closed") {
                state = first.value.state;
                question = "";
                return view(closingMessage[1], true, first.value.result);
            }
            return reject(first.value.result.speech);
        }
        const prompt = first.value;
        const prepared = prepare(prompt, state, {
            level,
            tutor,
            ui,
            explain,
            history: recent,
        });
        if (prepared.blocked) return reject();
        attempts++;
        const request = { ...prompt, tutor, level };
        const response = await provider.generate({ request, state, history: recent, prepared });
        const step = resolveTurn(plan, response);
        if (!step.accepted) {
            state = retrySlot(state, step.state.usage);
            if (live) throw Error("GENERATION_REJECTED");
            retryCode = undefined;
            return attempts >= maxCalls
                ? finish(true)
                : reject(
                      "Не получилось проверить ответ. Можно изменить фразу или отправить её ещё раз."
                  );
        }
        const speech = step.result.speech;
        dismissExercise(training);
        checked = !!(
            assessment?.rubric &&
            assessment.verdict !== "unclear" &&
            assessment.rubric.understandable === "yes" &&
            assessment.rubric.needsClarification === "no"
        );
        if (
            correct &&
            !target &&
            !support &&
            !ask &&
            !split?.control &&
            !ends &&
            command.kind === "answer" &&
            !trying &&
            !revising &&
            attempts < maxCalls
        ) {
            teach(training, step.state, prompt, assessment, learner, question, ui, attempts);
        }
        if (step.state.study) {
            state = step.state;
            topic = state.topic ?? "";
            const study = step.state.study;
            const verified = state.evidence.filter((e) =>
                study.samples.some((a) => e.answerId === a.answerId)
            );
            credits = study.step;
            independent = verified.filter(
                (e) => e.skill !== "recognize" && e.source?.kind === "independent"
            ).length;
            assisted = verified.filter((e) => e.source?.kind === "assisted").length;
            helps = study.helps;
            if (target) history.length = 0;
            else if (text) history.push({ role: "student", text });
            history.push({ role: "tutor", text: speech });
            if (state.phase === "Closed") {
                question = "";
                return view(speech, true, step.result);
            }
            if (!support) question = questionPart(speech) || speech;
            resume = support && !speech.includes(question) ? state.previousSpeech : "";
            if (ends || attempts >= maxCalls) return finish(!ends, speech);
            return view(speech, true, step.result);
        }
        const key = evidenceKey(learner);
        const r = assessment?.rubric;
        const evidence = step.state.evidence.at(-1);
        const source = evidence?.answerId === prompt.answerId ? evidence.source?.kind : undefined;
        const understood = r?.understandable === "yes" && r.needsClarification === "no";
        const relevant =
            r?.relevant === "yes" && ["relevant", "minor"].includes(assessment?.verdict ?? "");
        const original =
            source &&
            source !== "repetition" &&
            !history.some((h) => h.role === "tutor" && includesPhrase(h.text, learner));
        // A self-initiated question demonstrates independent speech, but does
        // not answer the pending task. Never count an echo or a hint request.
        if (
            ask &&
            !split?.mixed &&
            original &&
            source === "independent" &&
            r?.independent === "yes" &&
            understood &&
            relevant &&
            !/[а-яё]/iu.test(learner) &&
            /[a-z]{2}/iu.test(learner)
        ) {
            const id = "question:" + words(learner);
            if (!seen.has(id)) {
                seen.add(id);
                independent++;
                questions++;
                if (!example) example = learner;
            }
        }
        if (!support && !target && understood && (!ask || split?.mixed)) {
            if (
                revising &&
                reviewForm &&
                original &&
                source === "selfCorrection" &&
                assessment &&
                confirmRevision({ assessment })
            ) {
                corrections++;
                repair = { before: reviewForm.before, after: learner, issue: "open form" };
            } else if (
                fixed &&
                pending &&
                source === "selfCorrection" &&
                relevant &&
                original &&
                verifiedEdit(assessment, true)
            ) {
                corrections++;
                repair = { before: pending.text, after: learner, issue: pending.issue };
            } else if (
                !fixed &&
                !revising &&
                !needsModel &&
                original &&
                key &&
                !seen.has(key) &&
                !/[а-яё]/iu.test(learner)
            ) {
                seen.add(key);
                const onTask = relevant && answersQuestion(learner, question);
                if (source === "independent" && r.independent === "yes") {
                    independent++;
                    if (!training.open && (onTask || !example)) example = learner;
                } else if (source === "assisted") {
                    assisted++;
                    if (!training.open) assistedExample = learner;
                }
                if (onTask) {
                    credits++;
                    if (source === "independent" && r.independent === "yes") contributions++;
                }
            }
            if (relevant && !needsModel && source !== "repetition") {
                facts.push(learner);
                const edited = fixed ? pending?.text : revising ? reviewForm?.before : undefined;
                if (edited && exchanges.at(-1)?.answer === edited)
                    exchanges[exchanges.length - 1].answer = learner;
                else if (!edited && original && question && answersQuestion(learner, question))
                    exchanges.push({ question, answer: learner });
                if (!detail && content(learner).length && !fixed && !needsModel) detail = learner;
            }
        }
        state = step.state;
        if (state.phase === "Closed") {
            question = resume = "";
            return view(speech, true, step.result);
        }
        topic = nextTopic;
        intent = nextIntent;
        if (support) {
            helps++;
            if (!query && !repeat) struggles++;
            if (nextIntent === "simplify" && questionPart(speech)) {
                question = questionPart(speech);
                state = { ...state, previousSpeech: question };
            }
            resume = !speech.includes(question) ? question : "";
        } else {
            resume =
                split?.control === "memory" && !split.mixed && !questionPart(speech)
                    ? question
                    : "";
            if (questionPart(speech)) question = questionPart(speech);
            else if (full && !ask && !pending && relevant && !support) question = "";
            struggles = assessment?.verdict === "unclear" ? struggles + 1 : 0;
            if (reviewForm) reviewForm = undefined;
            if (
                !classroom &&
                nextIntent === "develop" &&
                !practised &&
                original &&
                relevant &&
                understood &&
                assessment?.verdict === "minor" &&
                r.grammarCorrect === "no" &&
                /\b(?:try|say|write|repeat|fix|correct|change|rewrite|check|improve)\b[^.?!]*\b(?:again|sentence|verb|form|ending|article|tense|it|that)\b/i.test(
                    speech
                )
            ) {
                reviewForm = { before: text, clue: speech };
                practised = true;
            }
            if (nextIntent === "notice" && focus) {
                pending = focus;
                practised = true;
            } else if (trying || target) pending = undefined;
        }
        if (target) {
            facts.length = exchanges.length = 0;
            contributions = 0;
            detail = "";
            practised = false;
        } else if (text) history.push({ role: "student", text });
        history.push({ role: "tutor", text: speech });
        if (ends || attempts >= maxCalls) return finish(!ends, speech);
        return view(speech, true, step.result);
    }
    const initial = start ? await act({ kind: "answer", text: start }) : view(opening, true);
    // Serverless requests may land on different instances. Serialize only lesson data.
    // The provider, access credentials and budget never travel with this checkpoint.
    function checkpoint() {
        return structuredClone({
            training,
            state,
            topic,
            question,
            intent,
            independent,
            questions,
            credits,
            helps,
            attempts,
            contributions,
            detail,
            resume,
            corrections,
            assisted,
            practised,
            pending,
            reviewForm,
            repair,
            retryCode,
            example,
            assistedExample,
            struggles,
            facts,
            exchanges,
            history,
            seen: [...seen],
        });
    }
    function restore(saved: ReturnType<typeof checkpoint>) {
        const copy = structuredClone(saved);
        training = copy.training ?? { results: [], shown: [] };
        ({
            state,
            topic,
            question,
            intent,
            independent,
            questions,
            credits,
            helps,
            attempts,
            contributions,
            detail,
            resume,
            corrections,
            assisted,
            practised,
            pending,
            reviewForm,
            repair,
            retryCode,
            example,
            assistedExample,
            struggles,
        } = copy);
        facts.splice(0, facts.length, ...copy.facts);
        exchanges.splice(0, exchanges.length, ...copy.exchanges);
        history.splice(0, history.length, ...copy.history);
        seen.clear();
        for (const key of copy.seen) seen.add(key);
    }
    return { initial, act, calls: () => attempts, checked: () => checked, checkpoint, restore };
}
