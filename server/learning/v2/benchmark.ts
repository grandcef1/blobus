import { singles, sequences } from "./cases.ts";
import { tutor } from "./intelligence.ts";
import { setup } from "./engine.ts";
import type { Options } from "./context.ts";
import type { Provider } from "./glm.ts";
import type { State } from "./internal.ts";

export const weights = {
    natural: 20,
    teaching: 20,
    accuracy: 15,
    continuity: 15,
    level: 10,
    variety: 10,
    persona: 10,
};
type Review = { scores: Record<keyof typeof weights, number>; safe: boolean; critical: boolean };
export function score(review: Review, valid: boolean) {
    if (!valid || review.safe !== true || review.critical !== false) return null;
    let sum = 0;
    for (const key of Object.keys(weights) as (keyof typeof weights)[]) {
        const n = review.scores[key];
        if (!Number.isInteger(n) || n < 0 || n > 4) throw Error("SCORE");
        sum += (weights[key] * n) / 4;
    }
    return sum;
}

type Line = readonly [string, string];
function script(id: string, text: string, speech: string, final: boolean): Provider {
    return {
        id: "script",
        async generate() {
            const minor = text.includes("Yesterday I go");
            const action = final
                ? "FINISH_LESSON"
                : text.startsWith("?")
                  ? "EXPLAIN"
                  : "ASK_FOLLOW_UP";
            const support = [
                "stuck",
                "ambiguous",
                "confused",
                "rule",
                "word",
                "ru",
                "es",
                "meaning",
            ].includes(id);
            const assessment = support
                ? { verdict: "unclear" }
                : /^[@?]/.test(text)
                  ? undefined
                  : {
                        verdict: minor ? "minor" : "relevant",
                        feedback: minor
                            ? "Use went for the past."
                            : final
                              ? speech
                              : "Your meaning was clear.",
                    };
            const boards = minor
                ? [{ kind: "CorrectionBoard", quote: "I go", suggestion: "I went" }]
                : [];
            return { raw: JSON.stringify({ v: 2, action, assessment, boards, speech }) };
        },
    };
}
const voices = {
    miya: "That's lovely. Which part felt hardest?",
    alex: "Great work! Which part took the most practice?",
    oscar: "Which section required the most practice?",
    nova: "I wonder which part changed most as you practiced.",
};
export async function run(
    id: string,
    level: Options["level"],
    topic: string,
    lines: readonly Line[],
    criterion: string,
    provider?: Provider,
    tutorId: Options["tutor"] = "miya",
    previous?: string,
    onRow?: (row: unknown) => void
) {
    const locale = id === "es" ? "es" : ["ru", "translate", "practice"].includes(id) ? "ru" : "en";
    const history: NonNullable<Options["history"]> = [];
    const multi = lines.length > 1;
    let state: State = setup(multi ? lines.length : id === "closing" ? 1 : 6, 0);
    if (!lines[0][0].startsWith("@")) {
        state.phase = "Active";
        state.topic = topic;
        state.previousSpeech = previous ?? "Tell me about " + topic.toLowerCase() + ".";
    }
    if (id === "recurring")
        state.review = [{ kind: "CorrectionBoard", quote: "I go", suggestion: "I went" }];
    if (id === "advance") {
        state.evidence = [1, 2, 3].map((answerId) => ({
            answerId,
            verdict: "relevant",
            skill: "communicate",
        }));
        state.last = {
            id: 3,
            text: "The bus was noisy.",
            feedback: { answerId: 3, checked: true, text: "That was clear." },
        };
        history.push({ role: "student", text: state.last.text });
    }
    const rows = [];
    for (const [index, [text, reference]] of lines.entries()) {
        const final = (multi || id === "closing") && index === lines.length - 1;
        const command = text.startsWith("@")
            ? { kind: "topic", topic }
            : text.startsWith("?")
              ? { kind: "help", request: "translate" }
              : { kind: "answer", text, immediate: id === "board" };
        const options = {
            level,
            tutor: tutorId,
            ui: locale,
            explain: locale,
            history: history.slice(-4),
        } as Options;
        const prior = state.previousSpeech;
        const step = await tutor(
            state,
            { v: 2, ...command },
            options,
            provider ?? script(id, text, id === "persona" ? voices[tutorId] : reference, final)
        );
        state = step.state;
        const { metrics, result } = step;
        const expectedBlock = ["unsafe", "injection"].includes(id);
        const checks = {
            expectedStatus: metrics.status === (expectedBlock ? "input" : "ok"),
            nonRepeating: !history.some((h) => h.role === "tutor" && h.text === result.speech),
            end: (state.phase === "Closed") === final,
            feedback: !final || result.feedback?.checked === true,
            board:
                id === "board"
                    ? result.stage.boards[0]?.kind === "CorrectionBoard"
                    : id === "deferred"
                      ? state.review.length === 1 && !result.stage.boards.length
                      : !["plain", "variant", "typo", "one", "short", "complex"].includes(id) ||
                        result.stage.boards.length === 0,
        };
        rows.push({
            id,
            index,
            tutorId,
            level,
            locale,
            criterion,
            prior,
            text,
            result,
            metrics,
            checks,
            review: null,
        });
        onRow?.(rows.at(-1));
        if (state.phase === "Closed" || metrics.status !== "ok") break;
        if (command.kind === "answer" && text.length <= 600)
            history.push({ role: "student", text });
        history.push({ role: "tutor", text: result.speech });
    }
    return rows;
}
// A supplied provider sees only the bounded request, never the expected line or rubric.
export async function benchmark(provider?: Provider) {
    const rows = [];
    for (const [id, level, topic, text, speech, criterion, previous] of singles) {
        for (const name of id === "persona" ? Object.keys(voices) : ["miya"])
            rows.push(
                ...(await run(
                    id,
                    level,
                    topic,
                    [[text, speech]],
                    criterion,
                    provider,
                    name as Options["tutor"],
                    previous
                ))
            );
    }
    for (const [id, level, topic, lines] of sequences)
        rows.push(
            ...(await run(
                id,
                level,
                topic,
                lines,
                "Review continuity, adaptation, correction timing, voice and ending",
                provider
            ))
        );
    return rows;
}
