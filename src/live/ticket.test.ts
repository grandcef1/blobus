import { expect, it } from "vitest";
import { classify } from "./ticket";
it.each([
    ["York", "short"],
    ["Bath, please.", "short"],
    ["I’d like go to York.", "missing"],
    ["I would like to go to Bath.", "verb"],
    ["I'd like a ticket to York.", "ticketNoun"],
])("classifies only supported A2 requests: %s", (phrase, kind) => {
    expect(classify(phrase)).toMatchObject({ kind });
});
it("accepts a noun without inventing a missing word", () => {
    expect(classify("I'd like a ticket.")).toBe("ticket");
    expect(classify("Can I book a seat?")).toBeUndefined();
    expect(classify("I'd like to go to Leeds")).toBeUndefined();
});
it.each(["nine", "9", "Ten, please.", "10"])("accepts train time %s", (value) => {
    expect(classify(value)).toMatch(/^(nine|ten)$/u);
});
