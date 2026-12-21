import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Identity } from "./Identity";
import {
    getTutorIdentity,
    identityVariants,
    primaryTutorIds,
    resolveTutor,
    tutors,
} from "./profiles";

function mediaPreference(initial = false) {
    const media = new EventTarget();
    let matches = initial;
    vi.stubGlobal("matchMedia", () => Object.assign(media, { matches }));
    return (reduced: boolean) => {
        matches = reduced;
        act(() => media.dispatchEvent(new Event("change")));
    };
}

afterEach(() => vi.unstubAllGlobals());

describe("Identity", () => {
    it("использует пять выбранных образов и сохраняет старые идентификаторы", () => {
        expect(tutors.map(({ id }) => id)).toEqual(primaryTutorIds);
        expect(primaryTutorIds.map((id) => getTutorIdentity(id)?.selected)).toEqual([
            "a",
            "b",
            "a",
            "a",
            "a",
        ]);
        for (const id of ["luna", "alex", "zoe", "max", "lira", "orion"])
            expect(resolveTutor(id)?.id).toBe(id);
        expect(resolveTutor("unknown")).toBeUndefined();

        const colors = new Set<string>();
        const contours = new Set<string>();
        for (const id of primaryTutorIds) {
            for (const variant of identityVariants) {
                const model = getTutorIdentity(id, variant);
                expect(model?.waves.length).toBeGreaterThanOrEqual(3);
                expect(model?.waves.length).toBeLessThanOrEqual(5);
                expect(model?.contours.length).toBeGreaterThan(0);
                colors.add(model?.color ?? "");
                contours.add(JSON.stringify(model?.contours));
            }
        }
        expect(colors.size).toBe(10);
        expect(contours.size).toBe(10);
    });

    it("отображает девять состояний и локализованное имя", () => {
        const { rerender } = render(<Identity id="miya" state="Idle" name="Mia" />);
        for (const state of [
            "Idle",
            "Waiting",
            "Listening",
            "Thinking",
            "Speaking",
            "Explaining",
            "Correcting",
            "Error",
            "Finished",
        ]) {
            rerender(<Identity id="miya" state={state} name="Mia" />);
            expect(screen.getByRole("img", { name: "Mia" })).toHaveAttribute(
                "data-pose",
                state.toLowerCase()
            );
        }
    });

    it("держит не больше двух слоёв при быстрых сменах и убирает уходящий слой", async () => {
        mediaPreference();
        const { container, rerender } = render(<Identity id="miya" state="Idle" />);
        const count = () => container.querySelectorAll(".live-tutor__identity").length;
        for (const id of ["kai", "oscar", "nova", "miya", "luna"]) {
            rerender(<Identity id={id} state="Idle" />);
            expect(count()).toBe(2);
        }
        await waitFor(() => expect(count()).toBe(1), { timeout: 1800 });
    });

    it("останавливает движение сразу после изменения системной настройки", () => {
        const changePreference = mediaPreference();
        const { container, rerender } = render(<Identity id="miya" state="Thinking" />);
        rerender(<Identity id="nova" state="Thinking" />);
        expect(container.querySelectorAll(".live-tutor__identity")).toHaveLength(2);
        changePreference(true);
        expect(screen.getByRole("img")).toHaveAttribute("data-active", "false");
        expect(container.querySelectorAll(".live-tutor__identity")).toHaveLength(1);
        changePreference(false);
        expect(screen.getByRole("img")).toHaveAttribute("data-active", "true");
    });
});
