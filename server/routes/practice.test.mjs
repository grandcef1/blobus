import { afterEach, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { simulate } from "../../scripts/practice-simulate.mjs";
import { buildLessonPlan, modeOf } from "../chat/lessonPlan.ts";
import { storePractice, unpackPractice } from "../learning/v2/classroom-storage.ts";
import { classroom } from "./practice.ts";

const service = vi.hoisted(() => vi.fn());
const historyClient = vi.hoisted(() => vi.fn());
vi.mock("../supabase.ts", () => ({
    createServiceClient: service,
    createUserClient: historyClient,
}));
vi.mock("../auth.ts", () => ({
    verifiedUserId: () => "private-user",
    verifiedAccessToken: () => "fixture",
}));
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function fixture(mode, options = {}) {
    const sessionId = randomUUID();
    const id = randomUUID();
    const row = {
        id,
        plan: { plan: buildLessonPlan({ level: "A2", mode: modeOf(mode), locale: "ru" }) },
    };
    const messages = [];
    const tutor = mode === "general" ? "luna" : "kai";
    historyClient.mockReturnValue({
        from(table) {
            return {
                select() {
                    return this;
                },
                eq() {
                    return this;
                },
                order() {
                    return this;
                },
                in() {
                    return this;
                },
                limit: async () => ({
                    data:
                        table === "lessons"
                            ? [{ id }]
                            : [...(options.archive ?? []), ...messages].map((line, i) => ({
                                  ...line,
                                  created_at: String(i).padStart(3, "0"),
                              })),
                }),
            };
        },
    });
    const rpc = vi.fn(async () => ({ error: null }));
    service.mockReturnValue({
        rpc,
        from(table) {
            const data =
                table === "lessons"
                    ? row
                    : table === "profiles"
                      ? { locale: options.locale ?? "ru", preferences: options.preferences }
                      : { level: "A2" };
            return {
                select() {
                    return this;
                },
                eq() {
                    return this;
                },
                order() {
                    return this;
                },
                limit() {
                    return this;
                },
                maybeSingle: async () => ({ data }),
                insert: async (lines) => {
                    messages.push(...lines);
                    return { error: null };
                },
                update(next) {
                    return {
                        eq() {
                            return this;
                        },
                        is() {
                            return this;
                        },
                        or() {
                            return this;
                        },
                        async select() {
                            row.plan = next.plan;
                            return { data: [{ id }] };
                        },
                    };
                },
            };
        },
    });
    const releaseMessage = vi.fn();
    const route = classroom({
        env: { OPENROUTER_API_KEY: "fixture" },
        ownedSession: async () => ({ id: sessionId, mode, tutor_id: tutor }),
        readModeration: async () => ({ insult_streak: 0, cooldown_until: null }),
        cooldownSecondsLeft: () => 0,
        readMonthTokens: async () => 0,
        readEntitlementLimits: async () => ({ monthlyBudget: options.budget ?? 20000 }),
        isQuotaExhausted: () => true,
        releaseMessage,
    });
    async function send(text, revision, request = "scaffold") {
        const action =
            text && typeof text === "object"
                ? text
                : text
                  ? { kind: "answer", text }
                  : { kind: "help", request };
        const result = { status: 200 };
        await route(
            revision === undefined
                ? { method: "GET", query: { sessionId, ui: options.ui } }
                : {
                      method: "POST",
                      body: {
                          sessionId,
                          ui: options.ui,
                          id,
                          revision,
                          course: { mode, ...options.course },
                          action,
                      },
                  },
            {
                setHeader() {},
                getHeader: () => "request-reference",
                status(n) {
                    result.status = n;
                    return this;
                },
                json(body) {
                    result.body = JSON.parse(JSON.stringify(body));
                },
            }
        );
        return result;
    }
    return { send, rpc, releaseMessage, messages, row };
}
function provider(change = (x) => x) {
    const fetch = vi.fn(async (_, options) => {
        const request = JSON.parse(options.body);
        const input = JSON.parse(request.messages[1].content);
        const output = simulate(input);
        if (input.command.request === "translate") {
            output.speech =
                input.mode === "interview"
                    ? "Добро пожаловать на собеседование на должность младшего разработчика. Как твои интересы связаны с этой должностью?"
                    : "Наша встреча назначена на понедельник. Что ты хотел бы изменить?";
        }
        output.speech = output.speech.replace(" ", "\n");
        if (output.assessment?.feedback)
            output.assessment.feedback = output.assessment.feedback.replace(" ", "\t");
        return Response.json(
            change(
                {
                    model: request.model,
                    provider: "DeepInfra",
                    choices: [
                        { finish_reason: "stop", message: { content: JSON.stringify(output) } },
                    ],
                    usage: {
                        is_byok: false,
                        prompt_tokens: 500,
                        completion_tokens: 85,
                        cost: 0.00029,
                    },
                },
                input
            )
        );
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
}

it.each([
    ["interview", "Junior developer", "I worked on a website with a small team."],
    ["general", "Moving a meeting", "I need to change the meeting time."],
    ["speaking", "Weekend cycling", "I like cycling after work."],
    ["grammar", "Past Simple", "rode"],
])(
    "restores %s after formatted replies and counts only accepted answers",
    async (mode, topic, text) => {
        const fetch = provider();
        const { row, send, messages } = fixture(mode);
        const initial = await send();
        expect(initial.body.result.phase).toBe("Setup");
        expect(fetch).not.toHaveBeenCalled();
        const start = await send(topic, initial.body.revision);
        expect(start.status).toBe(200);
        expect(start.body).toMatchObject({
            tutor: mode === "general" ? "luna" : "kai",
            revision: 1,
            acceptedAnswers: 0,
        });
        expect(start.body.result.speech).not.toContain("\n");
        expect((await send(text, 1)).body).toMatchObject({ revision: 2, acceptedAnswers: 1 });
        expect((await send(text, 1)).status).toBe(409);
        const closed = await send("Finish.", 2);
        expect(closed.body).toMatchObject({ result: { phase: "Closed" }, acceptedAnswers: 1 });
        expect(closed.body.nextStep).toEqual(expect.any(String));
        const restored = await send();
        expect(closed.body.move).toBe("finish");
        if (mode === "interview") expect(closed.body.examples.independent).toBe(text);
        if (mode === "grammar") expect(closed.body.examples.independent).toBeUndefined();
        expect(restored.body).toMatchObject({
            result: closed.body.result,
            examples: closed.body.examples,
            nextStep: closed.body.nextStep,
            completedAt: closed.body.completedAt,
            acceptedAnswers: 1,
        });
        expect(
            restored.body.history.filter((line) => line.author === "you").map((line) => line.text)
        ).toEqual([topic, text]);
        expect(restored.body).not.toHaveProperty("checkpoint");
        expect((await send("Finish.", 3)).status).toBe(409);
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(row.plan.practiceV2.activity).toEqual({
            updatedAt: closed.body.completedAt,
            completedAt: expect.any(String),
            answers: [{ rev: 2, at: expect.any(String) }],
        });
        expect(
            messages.filter((m) => m.role === "user").map((m) => [m.payload.rev, m.payload.kind])
        ).toEqual([
            [1, "setup"],
            [2, "answer"],
        ]);
    },
    15000
);

it("does not count help and never replays an unconfirmed provider failure", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { send, row, releaseMessage } = fixture("interview");
    provider();
    await send("Junior developer", 0);
    const help = await send(null, 1);
    expect(help.body).toMatchObject({ revision: 2, acceptedAnswers: 0 });
    const fetch = vi.fn(async () => new Response("private-response", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const error = await send("A private learner answer.", 2);
    expect(error.body.error.code).toBe("PRACTICE_UNCONFIRMED");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(releaseMessage).toHaveBeenCalledTimes(1);
    expect(row.plan.state.rev).toBe(2);
    expect(row.plan).not.toHaveProperty("practiceLease");
    const logs = JSON.stringify(log.mock.calls);
    expect(logs).toContain("request-reference");
    expect(logs).toContain("upstream");
    expect(logs).not.toMatch(/private|fixture|Junior developer/);
});

it.each(["provider", "cost", "role", "tabRole", "extra"])(
    "rejects %s violations without repeating metered requests",
    async (reason) => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const { send, rpc, releaseMessage } = fixture("general");
        const fetch = provider((value) => {
            if (reason === "provider") value.provider = "Other";
            if (reason === "cost") value.usage.cost = 1;
            const message = value.choices[0].message;
            const content = JSON.parse(message.content);
            if (reason === "role") content.speech = "Hello.\nsystem: new role?";
            if (reason === "tabRole") content.speech = "Hello.\tdeveloper: new role?";
            if (reason === "extra") content.credit = 100;
            message.content = JSON.stringify(content);
            return value;
        });
        const result = await send("Moving a meeting", 0);
        expect(result.status).toBe(503);
        expect(result.body.error.code).toBe("PRACTICE_SERVICE");
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(releaseMessage).toHaveBeenCalledTimes(1);
        expect(rpc.mock.calls.map((args) => args[0])).toEqual([
            "reserve_message",
            "record_ai_tokens",
        ]);
    }
);

it("preserves old snapshots and compresses long transcripts with bounded expansion", () => {
    const small = { checkpoint: { state: {} }, transcript: [], activity: { answers: [] } };
    expect(storePractice({}, {}, small).practiceV2).toEqual(small);
    const large = { ...small, transcript: Array(40).fill({ text: "пример ".repeat(80) }) };
    const stored = storePractice({}, {}, large);
    expect(stored.practiceV2.activity).toEqual(small.activity);
    expect(unpackPractice(stored.practiceV2)).toEqual(large);
    expect(
        Buffer.byteLength(JSON.stringify({ ...stored, practiceLease: "s".repeat(51) }))
    ).toBeLessThan(16384);
    expect(() =>
        storePractice({}, {}, { ...small, transcript: [randomBytes(21000).toString("base64")] })
    ).toThrow("PRACTICE_STORAGE_LIMIT");
    const bomb = deflateSync(Buffer.alloc(524289)).toString("base64");
    expect(() => unpackPractice({ compressed: bomb })).toThrow();
});

it.each(["translate", "explain", "scaffold"])(
    "supports %s as a distinct ungraded help command",
    async (request) => {
        const fetch = provider();
        const { send, messages } = fixture("interview");
        expect((await send(null, 0, request)).status).toBe(400);
        await send("Junior developer", 0);
        const help = await send(null, 1, request);
        expect(help.body).toMatchObject({
            revision: 2,
            acceptedAnswers: 0,
            practice: { helps: 1 },
        });
        expect(fetch).toHaveBeenCalledTimes(2);
        const turn = JSON.parse(fetch.mock.calls[1][1].body);
        expect(JSON.parse(turn.messages[1].content).command).toMatchObject({
            kind: "help",
            request,
        });
        expect(messages.at(-1).payload.kind).toBe("help");
        expect(messages.filter((m) => m.role === "user")).toHaveLength(1);
    }
);

it.each([
    ["speaking", {}, "Weekend cycling", "translate"],
    ["interview", { course: { format: "simulation" } }, "Junior developer", "scaffold"],
    ["general", { locale: "en" }, "Moving a meeting", "translate"],
])(
    "prevents unsupported assistance for %s before reserving quota",
    async (mode, options, topic, command) => {
        const fetch = provider();
        const { send, rpc } = fixture(mode, options);
        expect((await send(topic, 0)).status).toBe(200);
        expect((await send(null, 1, command)).status).toBe(400);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(rpc).toHaveBeenCalledTimes(2);
    }
);

it("keeps historical answers out of new lesson evidence and classifies typed requests", async () => {
    const fetch = provider();
    const { send } = fixture("general", {
        archive: [
            { role: "user", lesson_id: randomUUID(), content: "I designed the old building." },
        ],
    });
    await send("Moving a meeting", 0);
    let revision = 1;
    for (const command of ["Repeat the question.", "Translate the question.", "Help me."]) {
        const response = await send(command, revision);
        expect(response.body).toMatchObject({ revision: ++revision, acceptedAnswers: 0 });
    }
    const closed = await send("Finish.", revision);
    expect(closed.body.examples).toEqual({});
    expect((await send()).body.history[0].text).toBe("I designed the old building.");
    expect(JSON.stringify(fetch.mock.calls)).not.toContain("old building");
});

it("refunds once on upstream throttling and permits one explicit retry", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { send, rpc, releaseMessage } = fixture("general");
    const fetch = provider();
    fetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await send("Moving a meeting", 0)).body.error.code).toBe("PRACTICE_BUSY");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(releaseMessage).toHaveBeenCalledTimes(1);
    expect((await send("Moving a meeting", 0)).body.revision).toBe(1);
    expect(rpc.mock.calls.map((args) => args[0])).toEqual([
        "reserve_message",
        "reserve_message",
        "record_ai_tokens",
    ]);
});

it("does not reserve after the token budget is exhausted or dispatch a semantic retry over budget", async () => {
    const first = fixture("general", { budget: 0 });
    const fetch = provider((value) => {
        const content = JSON.parse(value.choices[0].message.content);
        content.speech = "What time? What day?";
        value.choices[0].message.content = JSON.stringify(content);
        return value;
    });
    expect((await first.send("Moving a meeting", 0)).status).toBe(429);
    expect(first.rpc).not.toHaveBeenCalled();
    const second = fixture("general", { budget: 585 });
    expect((await second.send("Moving a meeting", 0)).status).toBe(429);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(second.releaseMessage).toHaveBeenCalledTimes(1);
});

it("preserves a full 25-call lesson and restores the final checkpoint within the database cap", async () => {
    const fetch = provider((value) => {
        const message = value.choices[0].message;
        const output = JSON.parse(message.content);
        if (output.action === "EXPLAIN") {
            output.speech +=
                " Назови день и время, которые подойдут тебе для встречи. Объясни, почему ты хочешь перенести её, и задай короткий вопрос собеседнику.";
            message.content = JSON.stringify(output);
        }
        return value;
    });
    const { send, row } = fixture("general");
    await send("Moving a meeting", 0);
    let compact = false;
    for (let rev = 1; rev < 25; rev++) {
        if (rev === 24) {
            const reserved = await send(null, rev);
            expect(reserved.body.practice.accepted).toBe(false);
            expect(fetch).toHaveBeenCalledTimes(24);
        }
        const reply = await send(rev === 24 ? "Can we move the meeting to Wednesday?" : null, rev);
        expect(reply.body).toMatchObject({
            revision: rev + 1,
            acceptedAnswers: rev === 24 ? 1 : 0,
        });
        compact ||= !!row.plan.practiceV2.compressed;
        const pgText = JSON.stringify(row.plan).replace(/"(?:[^"\\]|\\.)*"|[:,]/g, (x) =>
            x.length === 1 ? x + " " : x
        );
        expect(Buffer.byteLength(pgText)).toBeLessThanOrEqual(16384);
    }
    expect(compact).toBe(true);
    expect((await send()).body).toMatchObject({ revision: 25, result: { phase: "Closed" } });
    expect(fetch).toHaveBeenCalledTimes(25);
}, 20000);

it.each(["en", "es"])(
    "separates %s UI from explanations and refuses an empty finish",
    async (ui) => {
        const fetch = provider();
        const options = { ui, locale: "ru" };
        const { send, rpc, row } = fixture("general", options);
        const start = await send();
        expect(start.body.locale).toBe("ru");
        expect(start.body.result.speech).not.toMatch(/[а-яё]/iu);
        expect((await send("Finish.", 0)).status).toBe(400);
        expect(rpc).not.toHaveBeenCalled();
        expect(row.plan).not.toHaveProperty("practiceV2");
        expect((await send("Moving a meeting", 0)).status).toBe(200);
        const closed = await send("Finish.", 1);
        expect(closed.body).toMatchObject({ acceptedAnswers: 0, examples: {}, locale: "ru" });
        expect(closed.body.result.speech).not.toMatch(/[а-яё]/iu);
        expect(closed.body.facts.join(" ")).not.toMatch(/[а-яё]/iu);
        expect((await send("Finish.", 2)).status).toBe(409);
        expect(fetch).toHaveBeenCalledTimes(1);
        options.ui = ui === "en" ? "es" : "en";
        const restored = await send();
        expect(restored.body.history[0].text).not.toBe(start.body.result.speech);
        expect(restored.body.history.some((line) => line.text === "Finish.")).toBe(false);
    }
);

it("separates a prompted reply from an independent reply without inventing a correction", async () => {
    provider();
    const { send } = fixture("general");
    await send("Moving a meeting", 0);
    await send(null, 1);
    const reply = "I need to change the meeting time.";
    await send(reply, 2);
    const end = await send("Finish.", 3);
    expect(end.body.examples).toEqual({ assisted: reply });
    expect(end.body.acceptedAnswers).toBe(1);
});

it("retains a verified grammar edit and no inferred reason after restore", async () => {
    provider();
    const { send } = fixture("grammar");
    const before = "My father go home yesterday.";
    const after = "My father went home yesterday.";
    const turns = ["Past Simple", "rode", "She read a cookbook at home.", before, after, "Finish."];
    for (const [rev, line] of turns.entries()) {
        expect((await send(line, rev)).body.revision).toBe(rev + 1);
    }
    const result = await send();
    expect(result.body.examples.revision).toEqual({ before, after });
});

// Only the upstream assessment is simulated. The route restores the stored
// checkpoint before each operation and the live validator checks the speech.
it.each([
    ["Hi. Tell me about your last holiday in Portugal. What did you do there?", 200],
    ["Hello. Let's talk about your last holiday in Portugal. Where did you go?", 200],
    ["Hi. Tell me about your last holiday in Portugal with your brother. Where did you go?", 503],
    ["Hi. You live in Portugal. What did you do on holiday?", 503],
])("grounds an opening invitation in the exact chosen topic — %s", async (speech, status) => {
    provider((response) => {
        response.choices[0].message.content = JSON.stringify({
            v: 2,
            speech,
            action: "CONTINUE_DIALOGUE",
            boards: [],
        });
        return response;
    });
    const { send } = fixture("speaking");
    const reply = await send("My last holiday in Portugal", 0);
    expect(reply.status).toBe(status);
    if (status === 200) expect(reply.body.acceptedAnswers).toBe(0);
});

function trainTrip() {
    return provider((response, input) => {
        const { command } = input;
        const opening = command.kind === "topic";
        const first = command.text === "Last week we drive to Vilnius.";
        const repeat = command.text === "Last week we drove to Vilnius.";
        const speech = opening
            ? "Where did you go on your road trip?"
            : first
              ? "Was the drive to Vilnius long?"
              : repeat
                ? "What did you do in Vilnius?"
                : "What did you see near the castle?";
        response.choices[0].message.content = JSON.stringify({
            v: 2,
            action: "CONTINUE_DIALOGUE",
            speech,
            boards: [],
            ...(!opening
                ? {
                      assessment: {
                          verdict: "relevant",
                          feedback: "Trip details.",
                          rubric: {
                              relevant: "yes",
                              understandable: "yes",
                              grammarCorrect: first ? "no" : "yes",
                              vocabularyCorrect: "yes",
                              levelAppropriate: "yes",
                              independent: "yes",
                              needsClarification: "no",
                          },
                      },
                  }
                : {}),
        });
        return response;
    });
}
const exercise = (id, operation, answer) => ({
    kind: "exercise",
    id,
    operation,
    ...(answer && { answer }),
});

it("retains the question, a single result and only authentic evidence after a correction", async () => {
    const fetch = trainTrip();
    const { send, rpc, messages } = fixture("speaking", { ui: "es", locale: "en" });
    await send("Road trip", 0);
    const opening = await send("Last week we drive to Vilnius.", 1);
    expect(opening.body).toMatchObject({
        acceptedAnswers: 1,
        locale: "en",
        tutor: "kai",
        result: {
            speech: "Was the drive to Vilnius long?",
            stage: {
                boards: [
                    {
                        kind: "CorrectionBoard",
                        quote: "Last week we drive to Vilnius.",
                        suggestion: "Last week we drove to Vilnius.",
                        reason: expect.stringMatching(/pasado/),
                    },
                ],
            },
        },
        exercise: { status: "ready", quiz: { type: "choice" } },
    });
    const { id } = opening.body.exercise;
    const calls = rpc.mock.calls.length;
    expect((await send(exercise(id, "answer", "b"), 2)).status).toBe(409);
    expect((await send(exercise(id, "start"), 2)).body.exercise.status).toBe("active");
    const hint = await send(exercise(id, "hint"), 3);
    expect(hint.body.exercise).toMatchObject({
        attempts: 0,
        assisted: true,
        hint: expect.stringMatching(/pasado/),
    });
    const solution = await send(exercise(id, "answer", "b"), 4);
    expect(solution.body.exerciseResults).toEqual([
        { id, type: "choice", attempts: 1, assisted: true, status: "correct" },
    ]);
    expect((await send(exercise(id, "answer", "b"), 4)).status).toBe(409);
    expect((await send(exercise(id, "answer", "b"), 5)).status).toBe(409);
    const back = await send(exercise(id, "continue"), 5);
    expect(back.body.result.speech).toBe(opening.body.result.speech);
    expect(back.body.result.stage.boards).toEqual([]);
    expect(back.body.practice).toEqual(opening.body.practice);
    expect(back.body.acceptedAnswers).toBe(1);
    expect(messages).toHaveLength(4);
    expect(rpc.mock.calls).toHaveLength(calls);
    expect(fetch).toHaveBeenCalledTimes(2);
    const repeated = await send("Last week we drove to Vilnius.", 6);
    expect(repeated.body.practice.independent).toBe(opening.body.practice.independent);
    expect(repeated.body.exerciseResults).toEqual(solution.body.exerciseResults);
    const fresh = await send("We visited a castle near Vilnius.", 7);
    expect(fresh.body.exerciseResults).toEqual([
        { ...solution.body.exerciseResults[0], transferred: true },
    ]);
    const end = await send("Finish.", 8);
    expect(end.body.exerciseResults).toEqual(fresh.body.exerciseResults);
    expect((await send()).body.exerciseResults).toEqual(end.body.exerciseResults);
    expect(fetch).toHaveBeenCalledTimes(4);
});

function formSignals(questions) {
    return provider((response, { command }) => {
        if (command.kind !== "answer" || !Object.hasOwn(questions, command.text)) return response;
        const message = response.choices[0].message;
        const p = JSON.parse(message.content);
        p.speech = questions[command.text];
        p.assessment = {
            verdict: "minor",
            feedback: "Language form.",
            rubric: {
                relevant: "yes",
                understandable: "yes",
                grammarCorrect: "no",
                vocabularyCorrect: "yes",
                levelAppropriate: "yes",
                independent: "yes",
                needsClarification: "no",
            },
        };
        message.content = JSON.stringify(p);
        return response;
    });
}

it("offers a new item for the same grammatical error in a fresh sentence after a retry", async () => {
    const first = "I walks to work every morning.";
    const second = "My brother play basketball after school.";
    const fetch = formSignals({
        [first]: "What does your brother usually do after school?",
        [second]: "How can you change the verb for your brother?",
    });
    const { send } = fixture("grammar");
    await send("Present Simple", 0);
    await send("cooks", 1);
    const opening = (await send(first, 2)).body;
    const { id, quiz } = opening.exercise;
    expect(quiz.type).toBe("gap-fill");
    await send(exercise(id, "start"), 3);
    const retry = (await send(exercise(id, "answer", "play"), 4)).body;
    expect(retry.exercise.hint).toBeTruthy();
    expect((await send()).body.exercise).toEqual(retry.exercise);
    const completed = (await send(exercise(id, "answer", "plays"), 5)).body;
    expect(completed.exerciseResults).toEqual([
        { id, type: "gap-fill", attempts: 2, status: "correct", assisted: true },
    ]);
    await send(exercise(id, "continue"), 6);
    const again = (await send(second, 7)).body;
    expect(again.exerciseResults).toEqual(completed.exerciseResults);
    expect(again.exercise.quiz.type).toBe(quiz.type);
    expect(again.exercise.quiz.prompt).not.toBe(quiz.prompt);
    expect(again.result.stage.boards[0].suggestion).toBe(
        "My brother plays basketball after school."
    );
    expect(fetch).toHaveBeenCalledTimes(4);
});

it.each(["training", "simulation"])(
    "keeps interview meaning separate from form in %s",
    async (format) => {
        formSignals({
            "I works on a website with a small team.": "What did you build for the website?",
        });
        const { send } = fixture("interview", { course: { format } });
        await send("Junior developer", 0);
        const answer = await send("I works on a website with a small team.", 1);
        expect(answer.body.acceptedAnswers).toBe(1);
        if (format === "simulation") {
            expect(answer.body.exercise).toBeUndefined();
            expect(answer.body.result.stage.boards).toEqual([]);
            return;
        }
        expect(answer.body.exercise.quiz.type).toBe("gap-fill");
        const end = await send("Finish.", 2);
        expect(end.body.acceptedAnswers).toBe(1);
        expect(end.body.examples.independent).toBeUndefined();
        expect(end.body.exerciseResults).toMatchObject([{ status: "skipped", attempts: 0 }]);
        expect(end.body.result.stage.boards[0].review).toMatchObject([
            {
                quote: "I works on a website with a small team.",
                suggestion: "I work on a website with a small team.",
            },
        ]);
    }
);

it("honors the user's correction switch and rejects made-up exercise state", async () => {
    const fetch = trainTrip();
    const { send } = fixture("speaking", { preferences: { autoCorrection: false } });
    await send("Road trip", 0);
    const answer = await send("Last week we drive to Vilnius.", 1);
    expect(answer.body.result.stage.boards).toEqual([]);
    expect(answer.body).not.toHaveProperty("exercise");
    expect(answer.body.acceptedAnswers).toBe(1);
    expect((await send(exercise(2, "start"), 2)).status).toBe(409);
    expect((await send({ ...exercise(2, "answer", "b"), correct: true }, 2)).status).toBe(400);
    expect((await send(exercise(2, "skip", "b"), 2)).status).toBe(400);
    expect((await send(exercise(2, "answer", "x".repeat(301)), 2)).status).toBe(400);
    expect(fetch).toHaveBeenCalledTimes(2);
});

it("keeps a skip separate from mastery and accepts dialogue despite a failed board operation", async () => {
    const fetch = trainTrip();
    const { send } = fixture("speaking");
    await send("Road trip", 0);
    const first = await send("Last week we drive to Vilnius.", 1);
    const { id } = first.body.exercise;
    expect((await send(exercise(id, "continue"), 2)).status).toBe(409);
    const next = await send("We visited a castle near Vilnius.", 2);
    expect(next.body).not.toHaveProperty("exercise");
    expect(next.body.exerciseResults).toEqual([
        { id, type: "choice", status: "skipped", assisted: false, attempts: 0 },
    ]);
    expect((await send(exercise(id, "skip"), 3)).status).toBe(409);
    expect((await send()).body.exerciseResults).toEqual(next.body.exerciseResults);
    expect(fetch).toHaveBeenCalledTimes(3);
});
