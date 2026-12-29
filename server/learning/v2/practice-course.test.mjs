import { describe, expect, it } from "vitest";
import { fullLesson, simulate } from "../../../scripts/practice-simulate.mjs";
import { practiceLesson } from "./practice-lesson.ts";
import { checkPractice } from "./practice-language.ts";

it.each([
    ["You go sailing before work.", true],
    ["You go sailing after work.", false],
    ["You always go sailing before work.", false],
    ["You own a boat.", false],
    ["You go hiking before work.", false],
])(
    "uses a short learner answer together with its actual question in recall %s",
    (speech, expected) => {
        const check = () =>
            checkPractice(
                {
                    v: 2,
                    speech,
                    action: "CONTINUE_DIALOGUE",
                    boards: [],
                    assessment: { verdict: "unclear" },
                },
                {
                    topic: "Coastal sailing",
                    question: "Which part is fun?",
                    text: "Do you remember when I go sailing?",
                    sources: ["Only before work."],
                    answered: [
                        { question: "Do you like coastal sailing?", answer: "Only before work." },
                    ],
                    intent: "initiative",
                    support: false,
                    closing: false,
                    initiative: true,
                    recalling: true,
                }
            );
        if (expected) expect(check).not.toThrow();
        else expect(check).toThrow();
    }
);
it.each([
    ["The garden sounds peaceful. Goodbye!", true],
    ["The garden sounds peaceful. See you next time.", true],
    ["That garden sounds peaceful. Take care!", true],
    ["Goodbye!", false],
    ["The garden sounds peaceful. You own a new car. Goodbye!", false],
    ["See you at your office on Monday. Goodbye!", false],
    ["The garden sounds peaceful. What will you plant?", false],
])("separates a farewell from the final reaction and new claims in %s", (speech, expected) => {
    const check = () =>
        checkPractice(
            {
                v: 2,
                speech,
                action: "CONTINUE_DIALOGUE",
                boards: [],
                assessment: { verdict: "unclear" },
            },
            {
                topic: "Community projects",
                question: "How did that feel?",
                text: "We had a quiet hour in the garden.",
                sources: ["We had a quiet hour in the garden."],
                answered: [],
                intent: "close",
                support: false,
                closing: true,
                initiative: false,
            }
        );
    if (expected) expect(check).not.toThrow();
    else expect(check).toThrow();
});
const cases = {
    general: [
        "Reserving a rehearsal space",
        "We need a rehearsal space for a school play.",
        "How much does the space cost?",
        "Tomorrow afternoon works for us.",
        "The group needs a piano in the room.",
        "Could we borrow a keyboard from another class?",
        "Is the keyboard included in the price?",
        "I prefer the keyboard because we have a small budget.",
        "Could you reserve a music stand as well?",
        "When can we collect the key?",
        "We need the key just before our rehearsal.",
        "We could practise outside if the room closes.",
        "We will collect the key in the afternoon and you will bring the keyboard.",
    ],
    grammar: [
        "Past Simple",
        "rode",
        "A neighbour planted beans near the fence.",
        "My colleague collected several stamps.",
        "They visited a seaside museum.",
        "We watched a funny film at home.",
        "I carried a blue folder into the classroom.",
        "I called my sister because I needed advice.",
        "I found your jacket inside my car.",
        "They explored a village by the sea.",
        "It rained all morning and the streets flooded.",
        "Water covered the roads after a long storm.",
        "I opened a small parcel and a butterfly escaped.",
    ],
    interview: [
        "Aquarium assistant",
        "I enjoy caring for fish and I learned about water quality in a course.",
        "I repaired the filter in our classroom tank.",
        "The fish became active and the water cleared.",
        "My patience helps me notice small changes in fish behaviour.",
        "A delivery arrived late at the animal centre.",
        "I chose a local supplier because we needed food quickly.",
        "I sent a short note to the volunteers.",
        "We had enough food for every tank.",
        "I would check the stock more often.",
        "I would check the water before cleaning the windows.",
        "I would keep that priority because animals depend on clean water.",
        "My experience with filters and supplies would help your team maintain healthy tanks.",
    ],
    speaking: [
        "Making paper puppets",
        "I like folding bright paper.",
        "The little faces always look different.",
        "It matters because my nephew loves funny stories.",
        "We made a little fox with two tails.",
        "I noticed it last weekend at a family party.",
        "My nephew gave the fox a name.",
        "It can be difficult to cut small ears.",
        "I could draw them with a pen instead.",
        "That would take less time and look softer.",
        "I might try a different design next Saturday.",
        "I would like to discuss how to move the arms.",
        "I would tell a friend to start with a simple shape.",
        "We made a fox together and my nephew invented a story.",
    ],
};
const answer = (lesson, text) => lesson.act({ kind: "answer", text });

describe("full practice lessons", () => {
    for (const mode of [...Object.keys(cases), "simulation"]) {
        it("requires a complete sequence of new contributions in " + mode, async () => {
            const simulation = mode === "simulation";
            const course = simulation ? { mode: "interview", format: "simulation" } : { mode };
            const lesson = await fullLesson(course);
            const lines = cases[course.mode];
            const questions = new Set();
            for (const [index, text] of lines.entries()) {
                const { result, practice, facts } = await answer(lesson, text);
                expect(practice.accepted, mode + " line " + index).toBe(true);
                if (index < lines.length - 1) {
                    expect(result.phase).not.toBe("Closed");
                    expect(result.speech).toMatch(/\?$/);
                    expect(questions.has(result.speech)).toBe(false);
                    questions.add(result.speech);
                    expect(practice.credits).toBe(simulation ? 0 : index);
                    expect(facts).toBeUndefined();
                    if (simulation) {
                        expect(practice.task).toBeUndefined();
                        expect(practice.independent).toBe(0);
                        expect(result.feedback).toBeNull();
                        expect(result.stage.boards).toEqual([]);
                    }
                } else {
                    expect(result.phase).toBe("Closed");
                    expect(result.stage.boards[0]).toMatchObject({
                        kind: "LessonSummary",
                        reason: "natural",
                    });
                    expect(questions.size).toBeGreaterThanOrEqual(12);
                    expect(practice.credits).toBe(index);
                    expect(practice.independent).toBe(index - (mode === "grammar" ? 1 : 0));
                    expect(result.speech).not.toContain("?");
                    expect(facts.join(" ")).toContain(lines.at(-1));
                }
            }
        });
    }

    it("keeps the active task through mistakes, requests for help and repeated answers", async () => {
        const lesson = await fullLesson({ mode: "grammar" });
        for (const text of cases.grammar.slice(0, 3)) await answer(lesson, text);
        const temporal = await answer(lesson, cases.grammar[2].slice(0, -1) + " last week.");
        expect(temporal.practice.credits).toBe(2);
        const repeated = await answer(lesson, cases.grammar[2]);
        expect(repeated.practice.credits).toBe(2);
        const hint = await lesson.act({ kind: "help" });
        expect(hint.practice.credits).toBe(2);
        expect(hint.practice.helps).toBe(1);
        expect(hint.practice.resume).toContain("?");
        const error = await answer(lesson, "My father go home yesterday.");
        expect(error.practice.credits).toBe(2);
        const corrected = await answer(lesson, "My father went home yesterday.");
        expect(corrected.practice.credits).toBe(3);
        expect(corrected.result.phase).not.toBe("Closed");
        expect((await answer(lesson, "Finish.")).result.stage.boards[0].reason).toBe("student");
    });

    it("uses a criterion, not a local prompt or a word list, to check a new domain", async () => {
        const requests = [];
        const lesson = await practiceLesson(
            "",
            {
                async generate({ prepared }) {
                    const data = JSON.parse(prepared.generation.messages[1].content);
                    requests.push(data);
                    const response = simulate(data);
                    if (data.command.kind === "answer") {
                        const aligned = !data.command.text.includes("unrelated");
                        response.assessment = {
                            verdict: aligned ? "relevant" : "irrelevant",
                            feedback: "A role-play contribution.",
                            rubric: {
                                relevant: aligned ? "yes" : "no",
                                understandable: "yes",
                                needsClarification: "no",
                                independent: "yes",
                                grammarCorrect: "unknown",
                                vocabularyCorrect: "unknown",
                                levelAppropriate: "unknown",
                            },
                        };
                        response.speech = aligned
                            ? [
                                  "Which detail would you like to discuss now?",
                                  "No deposit. Only the narrow size is free. Is that all right?",
                                  "What other requirement do you have?",
                                  "How would you handle a delay?",
                              ][data.study.step]
                            : "Can we return to your original request?";
                    }
                    return {
                        raw: JSON.stringify(response),
                        meter: { inputTokens: 0, outputTokens: 0, estimatedUsd: 0 },
                    };
                },
            },
            "general",
            "lesson"
        );
        for (const [index, text] of [
            "Community tool exchange",
            "A spare chisel for the weekend, if possible.",
            "A deposit as well?",
            "Just the narrow one, then.",
        ].entries()) {
            expect((await answer(lesson, text)).practice.credits).toBe(index);
        }
        const stay = await answer(lesson, "I would like an unrelated discount please.");
        expect(stay.practice.credits).toBe(3);
        const before = requests.at(-1).study.practice;
        expect(before.criterion).toBeTruthy();
        expect(before.recall).toContain("A spare chisel for the weekend, if possible.");
        expect(before).not.toHaveProperty("cue");
        expect(before.exchange).toContainEqual({
            learner: "A deposit as well?",
            partner: "No deposit. Only the narrow size is free. Is that all right?",
        });
        expect(JSON.stringify(before.exchange)).not.toContain("unrelated discount");
        const next = await answer(lesson, "Nothing wider than my thumb.");
        expect(next.practice.credits).toBe(4);
        expect(requests.at(-1).study.practice.criterion).toBe(before.criterion);
    });
});

describe("language support and source boundaries", () => {
    const check = (speech, help) =>
        checkPractice(
            {
                v: 2,
                action: help ? "EXPLAIN" : "ASK_FOLLOW_UP",
                speech,
                boards: [],
                ...(!help ? { assessment: { verdict: "unclear" } } : {}),
            },
            {
                text: help ? "Что означает while в этом вопросе?" : "I use sheets of paper.",
                question: "What do you read while you travel?",
                topic: "Reading during a trip",
                intent: help ? "word" : "develop",
                sources: [],
                support: help,
                word: help ? "while" : undefined,
                closing: false,
                initiative: false,
            }
        );
    it("permits an exact quotation in an explanation, preserving checks around it", () => {
        const quote =
            "Слово while в «What do you read while you travel» связывает одновременные действия.";
        expect(() => check(quote, true)).not.toThrow();
        expect(() => check(quote + " You own a boat.", true)).toThrow();
        expect(() => check("You live in London. " + quote, true)).toThrow();
    });
    it("distinguishes a request for original wording from an unverified possession", () => {
        expect(() =>
            check("How would you put those ideas together in your own words?", false)
        ).not.toThrow();
        expect(() => check("How did you repair your own boat?", false)).toThrow();
    });
});

describe("contrast integrity across arbitrary grammar topics", () => {
    const material = (speech) => ({
        async generate() {
            return {
                raw: JSON.stringify({ v: 2, speech, action: "ASK_FOLLOW_UP", boards: [] }),
                meter: { inputTokens: 0, outputTokens: 0, estimatedUsd: 0 },
            };
        },
    });
    it.each([
        [
            '"might" for predictions',
            "We walk here. We might walk here. Which word suggests uncertainty?",
            true,
        ],
        [
            "«in spite of» for contrast",
            "We ran in spite of the rain. We ran after the rain. Which phrase joins the event to an obstacle?",
            true,
        ],
        [
            "'would rather' for preferences",
            "I walk now. I walked home. Which words indicate a preference?",
            false,
        ],
        [
            "'would rather' for preferences",
            "I would rather sing. We would rather dance. Which phrase shows preference?",
            false,
        ],
        ["Past Perfect", "The guests had left. Which words refer to the earlier event?", false],
        [
            "Past Perfect",
            "The guests had left. The guests had left. Which sentence describes the earlier event?",
            false,
        ],
    ])("checks requested material for %s in %s", async (topic, speech, ok) => {
        const lesson = await practiceLesson(topic, material(speech), "grammar", "lesson");
        expect(lesson.initial.practice.accepted).toBe(ok);
        if (!ok) expect(lesson.initial.result.speech).not.toContain(speech);
    });

    it("never treats the tutor's question or a hint as the answer", async () => {
        const inputs = [];
        const lesson = await practiceLesson(
            "Past Simple",
            {
                async generate({ prepared }) {
                    const data = JSON.parse(prepared.generation.messages[1].content);
                    inputs.push(data);
                    return {
                        raw: JSON.stringify(simulate(data)),
                        meter: { inputTokens: 0, outputTokens: 0, estimatedUsd: 0 },
                    };
                },
            },
            "grammar",
            "lesson"
        );
        const query = lesson.initial.result.speech.split(". ").at(-1).split(" ")[0];
        await lesson.act({ kind: "help" });
        await answer(lesson, query);
        expect(inputs.at(-1).study.eligible).toBe(false);
        expect(inputs.at(-1).study.practice.contrast).toHaveLength(2);
        expect((await answer(lesson, cases.grammar[1])).practice.credits).toBe(1);
    });
});

it("returns the learner's own revision and a practice goal after a second attempt", async () => {
    const l = await fullLesson({ mode: "grammar" });
    const before = "My brother ride to the library yesterday.";
    const after = "My brother rode to the library yesterday.";
    for (const text of ["Past Simple", "rode", before, after]) await answer(l, text);
    const end = await answer(l, "Finish.");
    expect(end.practice.credits).toBe(2);
    expect(end.facts.some((line) => line.includes(before) && line.includes(after))).toBe(true);
});

it("discards role terms, grammar examples and evidence on a change of topic", async () => {
    const l = await fullLesson({ mode: "general" });
    for (const text of cases.general.slice(0, 5)) await answer(l, text);
    const other = await answer(l, "Let's talk about bicycle rentals instead.");
    expect(other.practice.credits).toBe(0);
    expect(other.practice.topic).toMatch(/bicycle/i);
    const end = await answer(l, "Finish.");
    expect(JSON.stringify(end.facts)).not.toMatch(/rehearsal|piano/);
});

it("separates a memory question from an answer, and never credits the recall itself", async () => {
    const l = await fullLesson({ mode: "speaking" });
    await answer(l, "Volunteering at a garden");
    await answer(l, "Only after work.");
    const mixed = await answer(l, "We repair the fences. Do you remember when I go?");
    expect(mixed.practice).toMatchObject({ accepted: true, credits: 2, independent: 2 });
    expect(mixed.result.speech).toMatch(/after work/i);
    const memory = await answer(l, "Do you remember when I go?");
    expect(memory.practice).toMatchObject({ accepted: true, credits: 2, independent: 2 });
    expect(memory.practice.resume).toContain("?");
    const end = await answer(l, "Finish.");
    expect(end.facts.join(" ")).toContain("We repair the fences.");
    expect(end.facts.join(" ")).not.toContain("remember");
});

it("keeps the reflection open for an unrelated answer and accepts a relevant conclusion", async () => {
    const lesson = await fullLesson({ mode: "speaking" });
    for (const text of cases.speaking.slice(0, -1)) await answer(lesson, text);
    const miss = await answer(lesson, "I love basketball.");
    expect(miss.result.phase).not.toBe("Closed");
    expect(miss.result.speech).toMatch(/\?$/);
    expect(miss.practice.credits).toBe(12);
    expect((await answer(lesson, cases.speaking.at(-1))).result.stage.boards[0].reason).toBe(
        "natural"
    );
});
