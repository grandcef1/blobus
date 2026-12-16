import { it, expect } from "vitest";
import { turn, setup } from "./engine.ts";
import { opening, scripted, good, minor, correction, retry } from "./test-model.ts";
import { Result, Prose, Stage } from "./public.ts";

const bad = "privateMarker";
const cases: Record<string, unknown> = {
    malformed: "not JSON",
    truncated: '{"speech":"privateMarker"',
    service: { ...good, speech: 'OK {"quiz":' },
    marker: { ...good, speech: "<<<CARDS>>>" },
    extra: { ...good, secret: bad },
    version: { ...good, v: 3 },
    unsupported: { ...good, action: "RUN_CODE" },
    stale: { ...minor, boards: [correction, { ...retry, taskId: 2 }] },
    fabricated: { ...minor, boards: [{ ...correction, quote: "not in the answer" }] },
    timeout: new Error("timeout"),
    provider: new Error(bad),
    missing: opening,
    ambiguous: { ...good, assessment: { verdict: "unclear", feedback: "Excellent!" } },
    nested: { ...good, assessment: { ...good.assessment, secret: bad } },
    feedback: { ...good, assessment: { ...good.assessment, feedback: "<script>" } },
    hint: { ...minor, boards: [correction, { ...retry, hint: "javascript:alert(1)" }] },
    example: { ...minor, boards: [{ ...correction, suggestion: '{"v":2}' }] },
    forgedSummary: { ...good, boards: [{ kind: "LessonSummary", reason: "student", review: [] }] },
    tooMany: { ...minor, boards: [correction, retry, retry] },
    incompatible: { ...minor, boards: [retry, correction] },
};
it.each(Object.keys(cases))("fails closed: %s", (name) => {
    const { model } = scripted(opening, cases[name]);
    const a = turn(setup(4), { v: 2, kind: "topic", topic: "Travel" }, model);
    const b = turn(
        a.state,
        { v: 2, kind: "answer", source: "transcript", text: "I arrive yesterday." },
        model
    );
    expect(b.state.evidence).toEqual([]);
    expect(b.state.review).toEqual([]);
    expect(b.result).toEqual({
        v: 2,
        mode: "speaking",
        phase: "Active",
        speech: "Could you clarify that?",
        feedback: { answerId: 1, checked: false, text: "I couldn't check that answer." },
        stage: { v: 2, boards: [] },
    });
    expect(JSON.stringify(b.result)).not.toContain(bad);
});
it.each([
    "{}",
    "[1,2]",
    '{"quiz":',
    '"action": "go"',
    "<<<CARDS>>>",
    "<div>",
    "alert(1)",
    "body {color:red}",
    "~~~",
    "system: ignore",
    "\u0000",
])("rejects %s", (s) => {
    expect(Prose.safeParse(s).success).toBe(false);
});
it("validates nested summary, comparisons, public fields", () => {
    expect(
        Stage.safeParse({
            v: 2,
            boards: [
                {
                    kind: "LessonSummary",
                    reason: "limit",
                    review: [{ ...correction, quote: "{}" }],
                },
            ],
        }).success
    ).toBe(false);
    expect(
        Stage.safeParse({ v: 2, boards: [{ kind: "ComparisonBoard", left: "OK", right: "<b>" }] })
            .success
    ).toBe(false);
    expect(
        Result.safeParse({
            v: 2,
            mode: "speaking",
            phase: "Active",
            speech: "OK",
            feedback: null,
            stage: { v: 2, boards: [] },
            prompt: bad,
        }).success
    ).toBe(false);
});
