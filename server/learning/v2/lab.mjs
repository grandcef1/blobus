import { glm } from "./glm.ts";
import { tutor } from "./intelligence.ts";
import { setup } from "./engine.ts";
import { Settings } from "./context.ts";
import { guard } from "./safety.ts";
import { Prose } from "./public.ts";
import { createInterface } from "node:readline/promises";
import { stdin, stdout, env, argv } from "node:process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Narrow probe: tests strict structured word explanations, not every Proposal variant.
const record = (properties) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
});
const literal = (value) => ({ type: typeof value, enum: [value] });
const str = { type: "string" };
const strict = {
    type: "json_schema",
    json_schema: {
        name: "word_help",
        strict: true,
        schema: record({
            v: literal(2),
            action: literal("EXPLAIN"),
            speech: str,
            assessment: record({ verdict: literal("unclear") }),
            boards: {
                type: "array",
                items: record({
                    kind: literal("ExplanationBoard"),
                    text: { type: "string", pattern: "^[^=\\n\\r]+$" },
                }),
            },
        }),
    },
};

export function lab(budget, maxCalls, transport = fetch) {
    if (!(budget > 0 && budget <= 0.2 && Number.isSafeInteger(maxCalls) && maxCalls > 0))
        throw Error("LIMIT");
    let spent = 0,
        calls = 0,
        stopped = false,
        busy = false;
    return {
        get spent() {
            return spent;
        },
        get stopped() {
            return stopped;
        },
        async step(state, command, options, schema = false) {
            if (stopped || busy) throw Error("STOP");
            busy = true;
            let route = null,
                sent = false,
                http = null;
            const capped = glm(
                env.OPENROUTER_API_KEY ?? "",
                async (url, init) => {
                    const body = JSON.parse(init.body);
                    if (schema) body.response_format = strict;
                    const pin = "deepinfra/fp4";
                    body.provider = {
                        only: [pin],
                        order: [pin],
                        allow_fallbacks: false,
                        require_parameters: true,
                        max_price: { prompt: 0.4, completion: 1.75, request: 0 },
                    };
                    const json = JSON.stringify(body);
                    const reserve = 0.0038;
                    if (
                        sent ||
                        calls >= maxCalls ||
                        spent + reserve > budget ||
                        Buffer.byteLength(json) > 5500 ||
                        body.max_tokens !== 600 ||
                        url !== "https://openrouter.ai/api/v1/chat/completions"
                    )
                        throw Error("CAP");
                    sent = true;
                    calls++;
                    const r = await transport(url, { ...init, body: json, redirect: "error" });
                    http = r.status;
                    const stream = r.body?.getReader();
                    if (!stream) throw Error("EMPTY");
                    let size = 0,
                        raw = "";
                    const decoder = new TextDecoder("utf-8", { fatal: true });
                    for (;;) {
                        const { done, value } = await stream.read();
                        if (done) break;
                        size += value.length;
                        if (size > 65536) {
                            await stream.cancel();
                            throw Error("SIZE");
                        }
                        raw += decoder.decode(value, { stream: true });
                    }
                    const data = JSON.parse(raw + decoder.decode());
                    route = {
                        provider: data.provider === "DeepInfra" ? "DeepInfra" : "unexpected",
                        finish: data.choices?.[0]?.finish_reason === "stop" ? "stop" : "other",
                        modelOK: data.model === body.model,
                        byok: data.usage?.is_byok ?? null,
                    };
                    return new Response(raw, { status: r.status });
                },
                env.CHAT_MODEL_PRIMARY
            );
            try {
                const x = await tutor(state, command, options, capped);
                const cost = x.metrics.billedUsd;
                if (cost !== null) spent += cost;
                if (
                    x.metrics.requests &&
                    (!sent ||
                        cost === null ||
                        cost > 0.0038 ||
                        route?.provider !== "DeepInfra" ||
                        !route.modelOK ||
                        route.byok !== false ||
                        x.metrics.outputTokens > 600)
                )
                    stopped = true;
                return { ...x, wire: { sent, http, route, schema } };
            } finally {
                busy = false;
            }
        },
    };
}
async function main() {
    const io = createInterface({ input: stdin, output: stdout });
    const rows = [];
    let includeText = false;
    try {
        const ask = async (label) => (await io.question(label + " > ")).trim();
        const tutor = await ask("miya / alex / oscar / nova");
        const level = await ask("A1–C2"),
            explain = await ask("en / ru / es");
        const settings = Settings.parse({ tutor, level, ui: explain, explain });
        const topic = Prose.max(100).parse(await ask("Тема без личных данных"));
        if (guard(topic, explain)) return;
        if (
            (await ask(
                "Только искусственные данные. До 10 запросов, локальный предел 0.04 USD. Для запуска введите START"
            )) !== "START"
        )
            return;
        includeText =
            (await ask(
                "Только для вымышленного диалога без личных данных введите EXPORT, иначе сохраняются только метрики"
            )) === "EXPORT";
        const session = lab(0.04, 10);
        let s = setup(10, 0),
            cmd = { kind: "topic", v: 2, topic };
        const history = [];
        while (!session.stopped) {
            const x = await session.step(s, cmd, { ...settings, history: history.slice(-4) });
            s = x.state;
            const { metrics: m, result: r } = x;
            console.log(r.speech, r.feedback?.text ?? "", r.stage.boards);
            console.log(
                "USD",
                m.billedUsd ?? (x.wire.sent ? "unknown" : "—"),
                "Σ known",
                session.spent,
                m.status
            );
            // Free text is opt-in. Never export rejected input or unvalidated content.
            const clean = (t) =>
                !t ||
                guard(t, explain) ||
                /[@\d]|https?:|(?:my name|i live|меня зовут|я живу|me llamo|vivo en)/iu.test(t)
                    ? "…"
                    : t;
            const transcript =
                includeText && ["ok", "local"].includes(m.status)
                    ? {
                          learner: clean(cmd.text ?? cmd.topic ?? cmd.request ?? cmd.kind),
                          tutor: clean(r.speech),
                          feedback: r.feedback ? clean(r.feedback.text) : null,
                      }
                    : undefined;
            rows.push({
                command: cmd.kind,
                transcript,
                phase: r.phase,
                metrics: m,
                boards: r.stage.boards.map((b) => b.kind),
            });
            if (s.phase === "Closed" || session.stopped) break;
            if (m.status === "ok") {
                if (cmd.kind === "answer" && Prose.safeParse(cmd.text).success)
                    history.push({ role: "student", text: cmd.text });
                history.push({ role: "tutor", text: r.speech });
            }
            const text = await ask("Ответ, /translate, /retry или /finish");
            cmd =
                text === "/finish"
                    ? { kind: "finish", v: 2 }
                    : text === "/translate"
                      ? { kind: "help", v: 2, request: "translate" }
                      : text === "/retry" && x.retryInput
                        ? x.retryInput
                        : { kind: "answer", v: 2, text };
        }
    } finally {
        io.close();
        if (rows.length) {
            const file = join(tmpdir(), "speaking-" + randomUUID() + ".json");
            writeFileSync(file, JSON.stringify(rows, null, 2), { flag: "wx" });
            console.log(file);
        }
    }
}
if (argv[1] && pathToFileURL(argv[1]).href === import.meta.url)
    main().catch(() =>
        console.error("Проверьте конфигурацию, ввод и лимиты. Повтор не выполнялся.")
    );
