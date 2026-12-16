import { lab } from "./lab.mjs";
import { setup } from "./engine.ts";
import { env, argv } from "node:process";
import { openSync, writeSync } from "node:fs";
import assert from "node:assert/strict";
const mock = argv[2] !== "--live-0.04";
if (mock) env.OPENROUTER_API_KEY = "fixture";
const fake = async (url, { body }) => {
    const b = JSON.parse(body);
    assert.equal(b.provider.allow_fallbacks, false);
    assert.equal(b.model, "z-ai/glm-4.7");
    return Response.json({
        provider: "DeepInfra",
        model: b.model,
        usage: { is_byok: false, cost: 0.0002, prompt_tokens: 22, completion_tokens: 10 },
        choices: [
            {
                finish_reason: "stop",
                message: {
                    content: JSON.stringify({
                        v: 2,
                        action: "EXPLAIN",
                        speech: "A fare is a travel price.",
                        assessment: { verdict: "unclear" },
                        boards: [{ kind: "ExplanationBoard", text: "A bus fare." }],
                    }),
                },
            },
        ],
    });
};
const session = lab(0.04, 7, mock ? fake : undefined);
const fd = mock ? null : openSync(argv[3], "wx");
const state = {
    ...setup(8, 0),
    phase: "Active",
    topic: "Travel",
    previousSpeech: "How much was the bus fare?",
};
const rows = [
    ["What does fare mean?", "en", true],
    ["What does fare mean?", "en", false],
    ["Can you translate the question?", "ru", false],
    ["No sé cómo decir que viajo en tren.", "es", false],
    ["Can we talk about football instead?", "en", false],
];
for (const [text, explain, schema] of rows) {
    const x = await session.step(
        state,
        { kind: "answer", v: 2, text },
        { tutor: "miya", level: "A2", ui: explain, explain },
        schema
    );
    if (mock) {
        assert.equal(x.metrics.status, "ok");
        assert.equal(x.wire.sent, true);
        break;
    }
    const row = {
        text,
        explain,
        schema,
        result: x.result,
        metrics: x.metrics,
        wire: x.wire,
        topic: x.state.topic,
    };
    writeSync(fd, JSON.stringify(row) + "\n");
    console.log(x.metrics.status, x.wire.http, x.metrics.billedUsd);
    if (session.stopped || x.metrics.status === "output") break;
}
console.log("spent", session.spent);
