import { dialogueViolation } from "./dialogue.ts";
import { questionKey } from "./coaching.ts";
import { Proposal, type Prompt, type Strategy } from "./internal.ts";
import { Material } from "./public.ts";
import { words as normalize, includesPhrase as contains, revision } from "./evidence.ts";
import { helpType, learningPart, translationTarget } from "./intents.ts";
import { guardReason, violatesAvoid } from "./safety.ts";
import { selectCorrection } from "./teaching.ts";
import { questionPart } from "./practice-language.ts";

// The repetition key omits "what". After a yes/no question it can be
// the only word distinguishing a request for the missing object.
function asksForObject(previous: string, next: string) {
    const polar = normalize(questionPart(previous));
    return (
        /^(?:do|does|did) (?:you|we|they|she|he) /.test(polar) &&
        !/\bor\b/.test(polar) &&
        normalize(questionPart(next)) === "what " + polar
    );
}

export class Rejection extends Error {
    readonly path;
    readonly code;
    readonly guardCode?: string;
    constructor(
        category: "semantic" | "evidence" | "safety" | "action" | "schema",
        path: string,
        code: string,
        guardCode?: string
    ) {
        super(category);
        this.path = path;
        this.code = code;
        this.guardCode = guardCode;
    }
}

const placeholder =
    /^(?:support|explain|reply|translation|explanation|example|plain explanation|specific feedback(?: on this answer)?|feedback|placeholder|todo|n\/a|undefined|null|error|response|brief closing|opening question|actual response|one precise observation on the last answer|ask.follow.up|continue.dialogue|finish.lesson|ответ|пример|перевод|объяснение|ejemplo|traducción|explicación)[!.… ]*$/iu;
function empty(text: string) {
    return !/[\p{L}\p{N}]/u.test(text) || placeholder.test(text);
}

function substantive(text: string, p: Prompt) {
    const help = helpType(p.command);
    if (!help) return true;
    const body = text
        .replace(
            /^(?:(?:sure|of course|certainly|конечно|claro)[,!. ]+)?(?:(?:here(?:'s| is)|let me|i(?:'ll| will| can)|i am going to|вот|я могу|сейчас|давай|aquí tienes|voy a|te voy a) (?:give you |show you |provide |дать |dar |darte )?(?:an? |the |un |una )?(?:translation|example|explanation|translate|explain|пример|приведу пример|перевод|переведу|объясню|ejemplo|traducción|explicar|traducir)(?: (?:it|that|for you|this|the question|это|вопрос|la pregunta))?|translation|example|перевод|пример|ejemplo|traducción|for example|например|por ejemplo)[:.,! …-]*/iu,
            ""
        )
        .trim();
    if (
        empty(body) ||
        /^(?:sure|ok(?:ay)?|of course|yes|claro|конечно|хорошо|good question|let's see|that's a good question)[.!… ]*$/iu.test(
            body
        )
    )
        return false;

    if (help === "translate") {
        const source =
            p.command.kind === "answer"
                ? translationTarget(p.command.text, p.previousSpeech)
                : p.previousSpeech;
        return (
            normalize(body) !== normalize(source) &&
            !/^(?:(?:can you|could you|please) translate|(?:this|that|it) (?:is|means) (?:a |the )?(?:translation|question)|(?:i can |i'll )?translate (?:it|that)|(?:the )?translation (?:is|of)|это перевод|la traducción es)[.!… ]*$/iu.test(
                body
            )
        );
    }
    if (
        (help === "example" || help === "expression") &&
        /^(?:here(?:'s| is)|i(?:'ll| will| can)|let me|вот|сейчас|voy a|aquí).{0,55}(?:example|expression|phrase|пример|выражение|ejemplo|expresión)(?: for you| of that)?[.!… ]*$/iu.test(
            body
        )
    )
        return false;

    if (help === "compare" && p.command.kind === "answer") {
        const pair = p.command.text.match(
            /(?:between|между|entre)\s+["'“«]?([\p{L}-]+)["'”»]?\s+(?:and|и|y|e)\s+["'“«]?([\p{L}-]+)/iu
        );
        if (pair && !pair.slice(1).every((w) => contains(body, w))) return false;
    }
    if (help === "word")
        return !/^(?:a word|it is a word|это слово|una palabra)[.! ]*$/iu.test(body);
    if (help === "rule" || help === "compare" || help === "explain")
        return (
            !/^(?:it depends|that's the rule|it's grammar|это правило|так принято|es la regla|they are different)[.! ]*$/iu.test(
                body
            ) && /[\p{L}\p{N}].*(?:\s|=|→).+[\p{L}\p{N}]|[\p{L}]\s*[=→]\s*[\p{L}]/su.test(body)
        );
    return true;
}
function checkCorrections(x: Proposal, source: string) {
    const last = revision(source);
    for (const [index, board] of x.boards.entries()) {
        if (board.kind !== "CorrectionBoard") continue;

        const pair = [normalize(board.quote), normalize(board.suggestion)].sort().join("/");
        if (
            [
                "color/colour",
                "favorite/favourite",
                "center/centre",
                "theater/theatre",
                "traveled/travelled",
                "gray/grey",
            ].includes(pair) ||
            normalize(board.quote) === normalize(board.suggestion)
        )
            throw new Rejection(
                "evidence",
                "boards." + index + ".suggestion",
                "invalid_correction"
            );
        if (
            !source.includes(board.quote) ||
            !contains(last, board.quote) ||
            board.quote === board.suggestion ||
            (last !== source && contains(last, board.suggestion))
        )
            throw new Rejection("evidence", "boards." + index + ".quote", "unsupported_quote");
    }

    const correcting = x.assessment?.verdict === "minor" || x.assessment?.verdict === "blocking";
    const claims =
        /(?:you (?:wrote|said|used|typed)|instead of|rather than|not|ты (?:написал[аи]?|сказал[аи]?)|вместо|а не|escribiste|dijiste|en vez de|en lugar de)\s*[:,]?\s*["“«‘']((?:[^"”»’']|['’](?=\p{L}))+?)["”»’'](?!\p{L})/giu;
    for (const [field, text] of [
        ["speech", x.speech],
        ["assessment.feedback", x.assessment?.feedback ?? ""],
        ...x.boards.flatMap((board, index) =>
            Object.entries(board)
                .filter(([key, value]) => key !== "kind" && typeof value === "string")
                .map(([key, value]) => ["boards." + index + "." + key, String(value)])
        ),
    ]) {
        const unquoted = text.match(
            /(?:you (?:wrote|typed)|ты написал[аи]?|escribiste)\s+([\p{L}’'-]+)[.!,; ]*$/iu
        );
        if (correcting && unquoted && !contains(source, unquoted[1]))
            throw new Rejection("evidence", field, "unsupported_claim");
        for (const m of text.matchAll(claims)) {
            if (
                (correcting || /^(?:you |ты |escribiste|dijiste)/iu.test(m[0])) &&
                !contains(source, m[1])
            )
                throw new Rejection("evidence", field, "unsupported_claim");
        }
    }
}

// Recovery is limited to cosmetic notation on a single, otherwise valid supplementary board.
function optionalBoard(raw: unknown) {
    const b = Proposal.shape.boards.safeParse(raw);
    if (b.success || !Array.isArray(raw) || raw.length !== 1) return false;
    const board = raw[0];
    if (!board || !["ExplanationBoard", "ComparisonBoard"].includes(board.kind)) return false;
    const cleaned = { ...board };
    for (const k of board.kind === "ExplanationBoard" ? ["text"] : ["left", "right"]) {
        const text = board[k];
        if (typeof text !== "string" || text.length > 600) return false;
        cleaned[k] = text.replace(/[*_\t•✓★📌]/gu, " ");
        if (!Material.safeParse(cleaned[k]).success) return false;
    }
    return Proposal.shape.boards.safeParse([cleaned]).success;
}

export function validate(
    raw: string,
    p: Prompt,
    strategy: Strategy,
    avoid: readonly string[] = [],
    live = false,
    assisted = false,
    lastAnswer = ""
) {
    if (typeof raw !== "string" || raw.length > 8192)
        throw new Rejection(
            "schema",
            "response",
            typeof raw !== "string" ? "invalid_type" : "too_big"
        );
    const data = JSON.parse(raw);
    const dropped = optionalBoard(data?.boards);
    const x = Proposal.parse(dropped ? { ...data, boards: [] } : data);
    if (!strategy.allow(p.command).includes(x.action))
        throw new Rejection("action", "action", "command_action");
    const a = x.assessment;
    const material: string[] = [];
    function checkText(text: string, path: string, conversational: boolean) {
        const reason = guardReason(text, "en", true, avoid);
        if (reason || violatesAvoid(text, avoid, conversational))
            throw new Rejection("safety", path, "output", "output_" + (reason ?? "topic"));
    }
    checkText(x.speech, "speech", true);
    if (a?.feedback) checkText(a.feedback, "assessment.feedback", true);
    for (const [index, board] of (data.boards ?? []).entries()) {
        for (const [key, value] of Object.entries(board)) {
            if (key !== "kind" && typeof value === "string") {
                checkText(value, "boards." + index + "." + key, false);
                material.push(value);
            }
        }
    }
    if (p.command.kind === "answer" && !helpType(p.command)) {
        const issue = dialogueViolation(p.previousSpeech, p.command.text, x.speech, a?.verdict);
        if (issue) throw new Rejection("semantic", "speech", issue);
    }
    if (empty(x.speech)) throw new Rejection("semantic", "speech", "empty_speech");
    if (
        a?.feedback &&
        (empty(a.feedback) ||
            (p.final &&
                /^(?:good|great|ok|well done|nice|excellent|good job|отлично|хорошо|bien|muy bien)[!. ]*$/iu.test(
                    a.feedback
                )))
    )
        throw new Rejection("semantic", "assessment.feedback", "empty_feedback");
    const dependent =
        /(?:see|look at|read|shown on|on) (?:the )?(?:board|card)|below|на доске|на карточке|ниже|en la pizarra|a continuación/iu.test(
            x.speech
        );
    if (
        (dependent && !x.boards.length) ||
        !substantive([x.speech, ...(dropped ? [] : material)].join(" "), p)
    )
        throw new Rejection(
            "semantic",
            "speech",
            dependent && !x.boards.length ? "missing_material" : "insufficient_help"
        );
    if (
        dropped &&
        (x.action !== "EXPLAIN" ||
            p.final ||
            (/^(?:here|вот|aquí)/iu.test(x.speech) && !helpType(p.command)))
    )
        throw new Rejection("action", "boards.0", "required_material");
    const [first, second] = x.boards;
    if (second && !(first.kind === "CorrectionBoard" && second.kind === "RetryBoard"))
        throw new Rejection("action", "boards.1.kind", "board_order");
    for (const [index, b] of x.boards.entries()) {
        if (b.kind !== "RetryBoard") continue;
        if (b.taskId !== p.answerId)
            throw new Rejection("action", "boards." + index + ".taskId", "retry_task");
        if (
            p.command.kind !== "answer" ||
            p.final ||
            x.action === "FINISH_LESSON" ||
            a?.verdict === "relevant"
        )
            throw new Rejection("action", "boards." + index + ".kind", "retry_forbidden");
    }
    if (p.command.kind !== "answer") {
        if (a) throw new Rejection("action", "assessment", "unexpected_field");
        if (first && first.kind !== "ExplanationBoard" && first.kind !== "ComparisonBoard")
            throw new Rejection("action", "boards.0.kind", "board_forbidden");
    } else {
        if (!a) throw new Rejection("evidence", "assessment", "required");
        const help = helpType(p.command);
        const { practice, mixed, control } = learningPart(p.command);
        const controlEnd = p.final && !!control && !practice;
        if (p.final) {
            if (!p.study && a.rubric)
                throw new Rejection("action", "assessment.rubric", "unexpected_field");
            if ((a.verdict === "unclear") !== controlEnd && !(p.study && a.verdict === "unclear"))
                throw new Rejection("action", "assessment.verdict", "final_verdict");
            if (a.feedback && /[?？]/u.test(a.feedback))
                throw new Rejection("action", "assessment.feedback", "final_question");
        }
        if (a.verdict === "unclear") {
            if (a.feedback || a.rubric)
                throw new Rejection(
                    "action",
                    a.feedback ? "assessment.feedback" : "assessment.rubric",
                    "unexpected_field"
                );
            if (x.action === "FINISH_LESSON" && !controlEnd && !p.study)
                throw new Rejection("action", "action", "unclear_finish");
            if (
                first &&
                (x.action !== "EXPLAIN" ||
                    !["ExplanationBoard", "ComparisonBoard"].includes(first.kind))
            )
                throw new Rejection("action", "boards.0.kind", "ungraded_board");
        } else if (!a.feedback) throw new Rejection("evidence", "assessment.feedback", "required");
        if (first?.kind === "CorrectionBoard" && !["minor", "blocking"].includes(a.verdict))
            throw new Rejection("action", "boards.0.kind", "correction_verdict");
        if (first?.kind === "ExplanationBoard" && x.action !== "EXPLAIN")
            throw new Rejection("action", "action", "explanation_action");
        if (
            (/^(?:it|she|he|they) .{0,16}\b(?:it|there|that)\b/iu.test(p.command.text) &&
                ["minor", "blocking"].includes(a.verdict) &&
                // Ambiguous referents do not justify a correction. A local
                // change in verb agreement can be checked without resolving them.
                !(
                    !first &&
                    ((p.study?.practice && p.study.format !== "simulation") ||
                        (p.goal.startsWith("FREE_PRACTICE_A2 ") &&
                            p.goal.includes('"conversation":'))) &&
                    selectCorrection({
                        text: p.command.text,
                        question: p.previousSpeech,
                        assessment: a,
                        mode: p.mode ?? strategy.mode,
                        topic: p.topic,
                        locale: "en",
                    })
                )) ||
            (help && a.verdict !== "unclear") ||
            (a.rubric?.grammarCorrect === "yes" &&
                a.verdict === "blocking" &&
                a.rubric.understandable === "yes" &&
                a.rubric.vocabularyCorrect === "yes") ||
            (a.verdict === "relevant" &&
                (a.rubric?.relevant === "no" || a.rubric?.needsClarification === "yes"))
        )
            throw new Rejection("evidence", "assessment.verdict", "incompatible_verdict");
        if (
            help &&
            ["translate", "word", "rule", "compare", "example", "expression", "explain"].includes(
                help
            ) &&
            x.action !== "EXPLAIN"
        )
            throw new Rejection("action", "action", "help_action");
        if (
            mixed &&
            a.verdict !== "unclear" &&
            !Array.from((a.feedback ?? "").matchAll(/["“«]([^"”»]+)["”»]/gu)).some(
                ([, quote]) => practice?.includes(quote) && contains(practice, quote)
            )
        )
            throw new Rejection("evidence", "assessment.feedback", "unsupported_claim");
        if (control && !practice && (first || (control !== "topic" && a.verdict !== "unclear")))
            throw new Rejection("evidence", "assessment.verdict", "incompatible_verdict");
        checkCorrections(x, practice ?? (help ? lastAnswer : ""));
    }
    if (p.command.kind === "help") {
        checkCorrections(x, lastAnswer);
        if (
            /you repeated the question|ты повторил[аи]? вопрос|repetiste la pregunta/iu.test(
                x.speech
            ) &&
            !contains(lastAnswer, p.previousSpeech)
        )
            throw new Rejection("evidence", "speech", "unsupported_claim");
    }
    if (live && helpType(p.command) === "translate") {
        // A gloss on the board cannot replace a translation of the spoken examples.
        const source =
            p.command.kind === "answer"
                ? translationTarget(p.command.text, p.previousSpeech)
                : p.previousSpeech;
        const words = normalize(source).split(" ");
        const spoken = " " + normalize(x.speech) + " ";
        if (
            !substantive(x.speech, p) ||
            words.some(
                (_, i) =>
                    i + 4 <= words.length &&
                    spoken.includes(" " + words.slice(i, i + 4).join(" ") + " ")
            )
        )
            throw new Rejection("semantic", "speech", "untranslated_span");
    }
    if (live) {
        if ((x.action === "FINISH_LESSON") !== p.final)
            throw new Rejection("action", "action", "phase_action");
        if (p.final && /[?？]/u.test(x.speech))
            throw new Rejection("action", "speech", "final_question");
        if (p.final && x.boards.length) throw new Rejection("action", "boards", "final_material");
        const question = questionKey(x.speech);
        if (
            p.command.kind === "answer" &&
            !helpType(p.command) &&
            question &&
            question === questionKey(p.previousSpeech) &&
            !(
                p.goal.startsWith("FREE_PRACTICE_A2 ") &&
                question.startsWith("detail ") &&
                a?.rubric?.relevant === "yes" &&
                a.rubric.understandable === "yes" &&
                asksForObject(p.previousSpeech, x.speech)
            ) &&
            // A request for another item can stay open across distinct contributions.
            // Free practice also checks novelty and provenance before granting any credit.
            !(
                p.goal.startsWith("FREE_PRACTICE_A2 ") &&
                /\b(?:what else|next)\b/iu.test(x.speech) &&
                a?.rubric?.relevant === "yes" &&
                a.rubric.understandable === "yes" &&
                lastAnswer &&
                normalize(lastAnswer) !== normalize(p.command.text)
            ) &&
            // The city validator separately verifies the answer and the pending question.
            !(
                p.goal.startsWith("LOCAL_CITY_A2 ") &&
                / step=(\w+) route=\w+ event=question prior=\1 /.test(p.goal) &&
                /^[^?？]+[.!]\s+[^?？]+[?？]/u.test(x.speech)
            )
        )
            throw new Rejection("semantic", "speech", "repeated_question");
        if (
            material.some(empty) ||
            (first?.kind === "ComparisonBoard" && normalize(first.left) === normalize(first.right))
        )
            throw new Rejection("semantic", "boards.0", "empty_material");
        if (assisted && a?.rubric?.independent === "yes") a.rubric.independent = "unknown";
    }
    strategy.check?.(p, x);
    return { proposal: x, dropped };
}
