import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Preview from "./Preview";
import { steps } from "./ticket";
vi.mock("./Identity", () => ({ Identity: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" } }) }));
vi.mock("@tanstack/react-query", () => ({
    useQueryClient: () => ({ getQueryData: () => undefined }),
}));
vi.mock("./useVoice", () => ({ useVoice: () => ({ stop: vi.fn(), phase: "ready" }) }));
function start() {
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
        configurable: true,
        value: vi.fn(),
    });
    render(<Preview />);
    fireEvent.click(screen.getByText(/Train tickets/));
}
function send(text: string) {
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: "Enter" });
}
function click(label: string) {
    fireEvent.click(screen.getByText(label));
}
it("keeps a draft while choosing and credits the choice only once", () => {
    start();
    send(steps[0].sample);
    expect(screen.queryByText(steps[1].sample)).toBeNull();
    click("…");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "my draft" } });
    click("for");
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("my draft");
    click("to");
    expect(screen.queryByRole("textbox")).toBeNull();
    click("Continue");
    send("Ten");
    send(steps[3].sample);
    expect(screen.getAllByText(/You chose to before go/)).toHaveLength(1);
    expect(screen.getByText(/on your own/)).toBeTruthy();
});
it("distinguishes a typed repair from a modelled transfer", () => {
    start();
    send(steps[0].sample);
    send(steps[1].sample);
    click("Continue");
    send("Nine");
    expect(screen.queryByText(steps[3].sample)).toBeNull();
    send("I'd like go to Bath.");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    click("Use sample");
    fireEvent.submit(screen.getByRole("textbox").closest("form")!);
    expect(screen.getByText(/corrected your York/)).toBeTruthy();
    expect(screen.getByText(/Answer with an example/)).toBeTruthy();
    expect(screen.queryByText(/on your own/)).toBeNull();
});
it("reveals the rule after two misses and allows an early finish", () => {
    start();
    send(steps[0].sample);
    click("…");
    click("at");
    expect(screen.queryByText(/When a verb/)).toBeNull();
    click("for");
    expect(screen.getByText(/When a verb/)).toBeTruthy();
    click("Finish");
    expect(screen.getByText(/saw the correction/)).toBeTruthy();
});
