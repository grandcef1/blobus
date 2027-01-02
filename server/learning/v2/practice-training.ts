import type { ExerciseAction, ExerciseResult, View } from "./cafe-public.ts";
import { includesPhrase, words } from "./evidence.ts";
import { buildExercise, checkExercise, type Exercise } from "./exercise.ts";
import type { Prompt, Proposal, State } from "./internal.ts";
import { Correction, type Locale } from "./public.ts";
import { guard, violatesAvoid } from "./safety.ts";
import { selectCorrection, verifiedTransfer } from "./teaching.ts";
import { revealText } from "../../chat/turnMachine.ts";

type Card = NonNullable<ReturnType<typeof selectCorrection>>;
type Active = Pick<NonNullable<View["exercise"]>, "id" | "status" | "attempts" | "assisted"> &
    Exercise & { board: Card };

// This state lives inside the existing private lesson checkpoint. An exercise
// is a substep of an assessed utterance, never another conversational turn.
export type Training = {
    open?: Active;
    results: (ExerciseResult & { skill: string })[];
    shown: string[];
    lastSkill?: string;
    pendingSkill?: string;
};

export class ExerciseConflict extends Error {}

function record(data: Training, card: Active, status: ExerciseResult["status"]) {
    if (data.results.some((item) => item.id === card.id)) return;
    data.results.push({
        id: card.id,
        skill: card.pattern,
        type: card.quiz.type,
        status,
        attempts: card.attempts,
        assisted: card.assisted,
    });
}

export function dismissExercise(data: Training) {
    if (!data.open) return;
    if (data.open.status !== "correct") record(data, data.open, "skipped");
    delete data.open;
}

export function exerciseStep(data: Training, action: ExerciseAction) {
    const card = data.open;
    if (!card || card.id !== action.id) throw new ExerciseConflict();
    const { operation } = action;
    if (operation === "skip" || operation === "continue") {
        if ((operation === "continue") !== (card.status === "correct"))
            throw new ExerciseConflict();
        dismissExercise(data);
        return;
    }
    if (operation === "start" && card.status === "ready") {
        card.status = "active";
        const q = card.quiz;
        const sample =
            q.type === "word-order"
                ? q.answer
                : q.prompt.split(" (")[0].replace("___", revealText(q));
        data.shown.push(sample);
        return;
    }
    if (card.status !== "active") throw new ExerciseConflict();
    if (operation === "hint") {
        card.assisted = true;
        return;
    }
    if (operation !== "answer" || !action.answer) throw new ExerciseConflict();
    card.attempts++;
    if (checkExercise(card.quiz, action.answer)) {
        card.status = "correct";
        record(data, card, "correct");
    } else {
        card.assisted = true;
    }
}

// Neither the answer key nor unrevealed hints travel to the browser.
export function trainingView(data: Training): Pick<View, "exercise" | "exerciseResults"> {
    const out: Pick<View, "exercise" | "exerciseResults"> = {};
    if (data.results.length)
        out.exerciseResults = data.results.map(
            ({ id, type, status, attempts, assisted, transferred }) => ({
                id,
                type,
                status,
                attempts,
                assisted,
                ...(transferred ? { transferred } : {}),
            })
        );
    const card = data.open;
    if (card) {
        const { id, quiz, status, attempts, assisted } = card;
        out.exercise = {
            id,
            status,
            attempts,
            assisted,
            quiz:
                quiz.type === "choice"
                    ? { type: quiz.type, prompt: quiz.prompt, options: quiz.options }
                    : quiz.type === "word-order"
                      ? { type: quiz.type, prompt: quiz.prompt, words: quiz.words }
                      : { type: quiz.type, prompt: quiz.prompt },
            ...(assisted && status === "active" ? { hint: card.hint } : {}),
        };
    }
    return out;
}

export function correctionOnStage(data: Training) {
    const b = data.open?.board;
    if (!b) return;
    return { kind: b.kind, quote: b.quote, suggestion: b.suggestion, reason: b.reason };
}

export function rememberShown(data: Training, state: State, text: string) {
    // The short-lived stage may already be gone when a learner pastes a
    // displayed example. Feed matches back into the existing evidence rules.
    const normalized = words(text);
    if (!normalized.includes(" ")) return;
    const match = data.shown.find((s) => includesPhrase(text, s) || includesPhrase(s, text));
    if (match) state.shown = [match, ...(state.shown ?? [])].slice(0, 8);
}

export function teach(
    data: Training,
    state: State,
    prompt: Prompt,
    assessment: Proposal["assessment"],
    text: string,
    question: string,
    ui: Locale,
    id: number
) {
    const evidence = state.evidence.at(-1);
    const source = evidence?.source?.kind;
    if (
        evidence?.answerId !== prompt.answerId ||
        source === "repetition" ||
        source === "selfCorrection" ||
        prompt.study?.skill === "recognize" ||
        prompt.study?.assistance ||
        prompt.study?.initiative
    )
        return;
    const r = assessment?.rubric;
    if (
        source === "independent" &&
        r?.independent === "yes" &&
        r.grammarCorrect === "yes" &&
        r.understandable === "yes" &&
        r.relevant === "yes" &&
        r.needsClarification === "no" &&
        assessment?.verdict === "relevant" &&
        !data.shown.some((s) => includesPhrase(text, s))
    ) {
        const practiced = data.results.findLast(
            (e) => e.status === "correct" && !e.transferred && verifiedTransfer(text, e.skill)
        );
        if (practiced) practiced.transferred = true;
    }
    const board = selectCorrection({
        text,
        question,
        assessment,
        mode: state.mode,
        topic: prompt.topic,
        locale: ui,
    });
    const last = data.lastSkill;
    delete data.lastSkill;
    const avoid = state.memory?.avoid ?? [];
    if (!board || guard(board.quote, ui, true, avoid) || guard(board.suggestion, ui, true, avoid))
        return;
    const skill = board.skill;
    const repeated = data.pendingSkill === skill;
    // Let conversation breathe. In grammar, a different sentence can expose
    // the same problem again even after a successful controlled exercise.
    const retryOnNewExample =
        state.mode === "grammar" &&
        data.results.at(-1)?.status === "correct" &&
        !state.review.some((e) => words(e.quote) === words(board.quote));
    if (
        (last && (state.mode !== "grammar" || (last === skill && !retryOnNewExample))) ||
        (state.mode !== "grammar" &&
            !repeated &&
            (skill === "article" || r?.grammarCorrect === "unknown"))
    ) {
        data.pendingSkill = skill;
        return;
    }
    if (state.phase !== "Active" || prompt.final) return;
    const variant = data.results.filter((e) => e.skill === skill).length;
    const task = buildExercise(board, ui, variant);
    if (!task || violatesAvoid(task.quiz.prompt, avoid, false)) return;
    data.open = { ...task, board, id, status: "ready", attempts: 0, assisted: false };
    data.shown.push(board.suggestion);
    data.lastSkill = skill;
    delete data.pendingSkill;
    state.shown = [board.suggestion, ...(state.shown ?? [])].slice(0, 8);
    const pair = { kind: board.kind, quote: board.quote, suggestion: board.suggestion };
    if (Correction.safeParse(pair).success) {
        state.review = [...state.review.filter((e) => e.quote !== pair.quote), pair].slice(-2);
    }
}
