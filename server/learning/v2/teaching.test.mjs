import { describe, expect, it } from "vitest";
import { selectCorrection, verifiedTransfer } from "./teaching.ts";
import { validate } from "./validation.ts";
import { speaking } from "./speaking.ts";

function input(text, opts = {}, rubric = {}) {
    return {
        text,
        question: "What happened?",
        mode: "speaking",
        topic: "Travel",
        locale: "ru",
        assessment: {
            verdict: "minor",
            feedback: "Subject and verb agreement.",
            rubric: {
                understandable: "yes",
                relevant: "yes",
                needsClarification: "no",
                independent: "yes",
                levelAppropriate: "unknown",
                grammarCorrect: "no",
                vocabularyCorrect: "unknown",
                ...rubric,
            },
        },
        ...opts,
    };
}
describe("server-selected corrections", () => {
    it.each([
        ["Yesterday I go to Warsaw.", "Yesterday I went to Warsaw.", "past_simple"],
        ["Last week, we ride through Madrid!", "Last week, we rode through Madrid!", "past_simple"],
        ["I meet Lucia yesterday.", "I met Lucia yesterday.", "past_simple"],
        ["Yesterday, we drive to Vilnius.", "Yesterday, we drove to Vilnius.", "past_simple"],
        ["She study music.", "She studies music.", "third_person_s"],
        ["She watch football.", "She watches football.", "third_person_s"],
        ["They goes there.", "They go there.", "third_person_s"],
        ["My sister often play tennis.", "My sister often plays tennis.", "third_person_s"],
        ["He are here.", "He is here.", "be_agreement"],
        ["I is ready.", "I am ready.", "be_agreement"],
        ["They is at work.", "They are at work.", "be_agreement"],
        ["She eats never meat.", "She never eats meat.", "word_order"],
        ["I have a apple.", "I have an apple.", "article"],
    ])("preserves the source and facts for %s", (text, suggestion, skill) => {
        expect(selectCorrection(input(text))).toMatchObject({
            kind: "CorrectionBoard",
            quote: text,
            suggestion,
            skill,
        });
    });
    it.each([
        ["Yes, she work here.", "she work here.", "she works here."],
        [
            "No, I am home. Yesterday, we fly to Lima!",
            "Yesterday, we fly to Lima!",
            "Yesterday, we flew to Lima!",
        ],
        ["They is late. I am waiting.", "They is late.", "They are late."],
        [
            "I like music. My brother often play jazz. ",
            "My brother often play jazz.",
            "My brother often plays jazz.",
        ],
    ])("quotes only the exact affected sentence in %s", (text, quote, suggestion) => {
        const change = selectCorrection(input(text));
        expect(change?.quote).toBe(quote);
        expect(change?.suggestion).toBe(suggestion);
    });
    it.each([
        ["Where did you go?", "I go there on Sundays."],
        ["Where did you go yesterday?", "I go there on weekends."],
        ["Where did you go?", "I usually go by train."],
        ["Where did you go?", "I have a travel card."],
        ["Where did he go?", "I go to work."],
        ["Where did you go? What do you do now?", "I go to college."],
        ["What did you read?", "I read a novel."],
        ["What do you do?", "I work in a library."],
        ["How long did it take?", "It took six hours by train."],
        ["What did you watch?", "I watched a film on my laptop."],
    ])("does not inherit a past error from %s for %s", (question, text) => {
        expect(
            selectCorrection(input(text, { question, mode: "grammar", topic: "Past Simple" }))
        ).toBeUndefined();
    });
    it("keeps the language judgement independent of the communicative verdict", () => {
        const a = input("I go to Prague.", { question: "Where did you go?" });
        a.assessment.verdict = "relevant";
        expect(selectCorrection(a)?.suggestion).toBe("I went to Prague.");
        a.assessment.rubric.grammarCorrect = "unknown";
        expect(selectCorrection(a)).toBeUndefined();
        expect(selectCorrection({ ...a, text: "Yesterday I go to Prague." })?.skill).toBe(
            "past_simple"
        );
        a.assessment.rubric.grammarCorrect = "yes";
        expect(selectCorrection(a)).toBeUndefined();
    });
    it("accepts a failed grammar criterion with understood meaning", () => {
        const a = input(
            "She work in retail.",
            { mode: "grammar", locale: "es" },
            { relevant: "no" }
        );
        expect(selectCorrection(a)?.reason).toContain("presente");
        expect(selectCorrection({ ...a, mode: "general" })).toBeUndefined();
    });
    it.each([
        "Yes.",
        "Kraków.",
        "May.",
        "I went to Warsaw yesterday.",
        "Yesterday I read a book.",
        "I like the colour.",
        "He likes it there.",
        "She go, sorry, she goes home.",
        "Yesterday I go, I went to Bilbao.",
        "She read a book.",
        "She go there. I mean she goes there.",
        "She go there. She goes home.",
        "Yesterday I fly there. I flew home.",
        "She go there. No, she stays here.",
        "I am ready. 'She go there.'",
        "She go home. I don't think so.",
        "She go and play tennis.",
        "She work when I work.",
        "She go she goes home.",
        "I have the tickets she bought yesterday.",
        "Maya play tennis.",
        "Yes, yesterday I read the news.",
        "Did she go home?",
        "She go — she goes there.",
        "She go or stay?",
        "I went to a university.",
        "He waited an hour.",
        "He saw a UFO.",
        "My friend Will works here.",
        "asdf qwer",
        "I go to my friend's every day.",
        "I go there every day since last week.",
        "She studies at home.",
        "I read yesterday's news.",
        "I go there tomorrow.",
        '"She go to school"',
        "She go to <b>school</b>",
        "They work in IT.",
        "Never mind, let's change the topic.",
    ])("declines a speculative edit even if the model reported an error in %s", (text) => {
        expect(selectCorrection(input(text))).toBeUndefined();
    });
    it("never edits a copied phrase or an ungraded, unclear or off-topic answer", () => {
        const text = "They is at home.";
        expect(
            selectCorrection(input(text, { question: "Repeat: They is at home." }))
        ).toBeUndefined();
        expect(selectCorrection(input(text, { assessment: undefined }))).toBeUndefined();
        expect(
            selectCorrection(input(text, { assessment: { verdict: "unclear" } }))
        ).toBeUndefined();
        for (const rubric of [
            { relevant: "no" },
            { understandable: "unknown" },
            { needsClarification: "yes" },
        ])
            expect(selectCorrection(input(text, {}, rubric))).toBeUndefined();
    });
    it.each([
        ["Do you cook at home?", "What do you cook at home?"],
        ["Hello. Did you eat before work?", "What did you eat before work?"],
        ["Does she read at night?", "What does she read at night?"],
    ])("distinguishes a new detail from a repeated question after %s", (previousSpeech, next) => {
        const { assessment } = input("Yes.", {}, { grammarCorrect: "yes" });
        assessment.verdict = "relevant";
        const prompt = {
            mode: "speaking",
            goal: 'FREE_PRACTICE_A2 {"conversation":{}}',
            topic: "Daily routines",
            command: { v: 2, kind: "answer", source: "text", text: "Yes." },
            previousSpeech,
            answerId: 2,
            final: false,
        };
        const check = (speech) =>
            validate(
                JSON.stringify({
                    v: 2,
                    action: "CONTINUE_DIALOGUE",
                    speech,
                    assessment,
                    boards: [],
                }),
                prompt,
                speaking(),
                [],
                true
            );
        expect(check(next).proposal.speech).toBe(next);
        expect(() => check(previousSpeech)).toThrow("semantic");
    });
    it("does not lose an otherwise valid continuation to a pronoun ambiguity check", () => {
        const { text, assessment } = input("She go there.");
        const prompt = {
            mode: "speaking",
            goal: 'FREE_PRACTICE_A2 {"conversation":{}}',
            topic: "Commuting",
            command: { v: 2, kind: "answer", source: "text", text },
            previousSpeech: "Where does she go?",
            answerId: 2,
            final: false,
        };
        const raw = JSON.stringify({
            v: 2,
            action: "ASK_FOLLOW_UP",
            speech: "How often does she go there?",
            assessment,
            boards: [],
        });
        expect(validate(raw, prompt, speaking(), [], true).proposal.speech).toContain("How often");
        expect(() =>
            validate(
                raw,
                { ...prompt, command: { ...prompt.command, text: "She likes it there." } },
                speaking(),
                [],
                true
            )
        ).toThrow("evidence");
    });
    it.each([
        ["We rode home.", "past_simple"],
        ["He often plays chess.", "third_person_s"],
        ["She is tired.", "be_agreement"],
        ["They never eat fish.", "word_order"],
        ["He often watches the news.", "word_order"],
        ["I saw an eagle.", "article"],
    ])("uses a positive form in %s as supporting evidence", (text, skill) => {
        expect(verifiedTransfer(text, skill)).toBe(true);
        expect(verifiedTransfer("I like tea.", skill)).toBe(false);
    });
    it.each([
        "I usually like to.",
        "I usually like.",
        "I usually play in the park.",
        "I usually play the.",
        "I usually play well.",
        "I usually play quietly.",
        "I usually like play.",
        "She usually eat fish.",
        "They usually eats fish.",
    ])("requires an agreeing verb and an object in %s", (text) => {
        expect(verifiedTransfer(text, "word_order")).toBe(false);
    });
});
