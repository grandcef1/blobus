import { describe, it, expect, vi } from "vitest";
import { previewLesson } from "../../../scripts/practice-simulate.mjs";

const send = (lesson, text) => lesson.act({ kind: "answer", text });
async function open(mode, topic) {
    const lesson = await previewLesson(typeof mode === "string" ? { mode } : mode);
    expect((await send(lesson, topic)).practice.accepted).toBe(true);
    return lesson;
}
describe("in-tab practice", () => {
    it("keeps answers in memory and separate between lessons", async () => {
        const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network"));
        try {
            const a = await open("speaking", "Outdoor drawing");
            const b = await open("speaking", "Museum visits");
            await send(a, "I like drawing trees.");
            const summary = await send(b, "Finish.");
            expect(summary.practice.independent).toBe(0);
            expect(JSON.stringify(summary)).not.toContain("trees");
            expect(network).not.toHaveBeenCalled();
        } finally {
            network.mockRestore();
        }
    });
    it("distinguishes a detail question from unrelated statements and answers a cost question", async () => {
        const l = await open("general", "Furniture delivery");
        await send(l, "I would like delivery of a desk next week.");
        expect((await send(l, "My neighbour owns a green parrot.")).practice.credits).toBe(1);
        const price = await send(l, "How much will it cost?");
        expect(price.practice.credits).toBe(2);
        expect(price.result.speech).toMatch(/euros/i);
        expect((await send(l, "Tomorrow afternoon works for me.")).result.phase).toBe("Closed");
    });
    it("does not mistake past read for a present agreement error", async () => {
        const l = await open("grammar", "Past simple");
        await send(l, "rode");
        await send(l, "I repaired my umbrella yesterday.");
        expect((await send(l, "She read a cookbook at home.")).practice.credits).toBe(3);
    });
    it("recognizes an explained choice, then checks the learner's own article", async () => {
        const l = await open("grammar", "Articles");
        expect(
            (await send(l, "I think the answer is an because apple starts with a vowel.")).practice
        ).toMatchObject({ credits: 1, independent: 0 });
        expect((await send(l, "My sister bought an shoes.")).practice.credits).toBe(1);
        expect((await send(l, "I have an umbrella.")).practice.credits).toBe(2);
    });
    it("rejects a future marker in an ordinary if-clause before accepting a revision", async () => {
        const l = await open("grammar", "First conditional");
        await send(l, "If");
        expect(
            (await send(l, "If I will see my neighbour, I will invite her.")).practice.credits
        ).toBe(1);
        expect((await send(l, "If I see my neighbour, I will invite her.")).practice.credits).toBe(
            2
        );
        expect((await send(l, "If my brother will study, he will pass.")).practice.credits).toBe(2);
        expect((await send(l, "He will pass if he studies.")).practice.credits).toBe(3);
    });
    it("asks for the link to the vacancy without coaching during simulation", async () => {
        const l = await open({ mode: "interview", format: "simulation" }, "Baker");
        const response = await send(l, "I enjoy repairing radios in my spare time.");
        expect(response.practice).toMatchObject({ credits: 0, independent: 0 });
        expect(response.result.speech).toMatch(/role/);
        expect(response.result.feedback).toBeNull();
        expect((await send(l, "Finish.")).practice.credits).toBe(0);
    });
});
