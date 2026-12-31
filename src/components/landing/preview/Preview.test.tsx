import { useState } from "react";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { galleryCopy } from "@/live/galleryCopy";
import { primaryTutorIds, type PrimaryTutorId } from "@/live/profiles";
import { LessonStagePreview } from "../LessonStagePreview";
import { TutorGallery } from "./TutorGallery";
import ru from "./ru.json";
import en from "./en.json";
import es from "./es.json";

const dictionaries = { ru, en, es };

function Preview() {
    const [tutorId, setTutor] = useState<PrimaryTutorId>(primaryTutorIds[0]);
    return (
        <>
            <LessonStagePreview tutorId={tutorId} cta={<a href="/onboarding">Start</a>} />
            <TutorGallery tutorId={tutorId} onSelect={setTutor} />
        </>
    );
}

async function setup(language: keyof typeof dictionaries) {
    const i18n = createInstance();
    await i18n.init({
        lng: language,
        resources: { [language]: { landingPreview: dictionaries[language] } },
        fallbackLng: false,
    });
    const user = userEvent.setup();
    render(
        <I18nextProvider i18n={i18n}>
            <Preview />
        </I18nextProvider>
    );
    return user;
}

const button = (name: string) => screen.getByRole("button", { name });

afterEach(() => vi.unstubAllGlobals());

it.each(["ru", "en", "es"] as const)("runs the whole demo offline in %s", async (language) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const user = await setup(language);
    const copy = dictionaries[language];

    await user.click(button(copy.translate));
    expect(screen.getByText(copy.translation.order)).toBeVisible();
    await user.click(button(copy.hint));
    expect(screen.getByText(copy.support.order)).toBeVisible();
    expect(screen.queryByText(copy.translation.order)).toBeNull();

    await user.click(button(copy.answer.latte));
    expect(screen.getByText(copy.question.fix)).toHaveFocus();
    expect(screen.getByText("a", { selector: "del" })).toBeVisible();
    expect(screen.getByText("an", { selector: "ins" })).toBeVisible();
    expect(screen.getByText(copy.explain)).toBeVisible();
    await user.click(button(copy.next));
    expect(screen.queryByText(copy.support.order)).toBeNull();
    expect(screen.getByText(copy.question.snack)).toBeVisible();
    await user.click(button("An"));
    expect(screen.getByRole("status")).toHaveTextContent(copy.retry);
    await user.click(button("A"));
    expect(screen.getByText(copy.question.done)).toHaveFocus();
    expect(screen.getByRole("link", { name: "Start" })).toBeVisible();
    await user.click(button(copy.restart));
    expect(screen.getByText(copy.question.order)).toHaveFocus();
    expect(screen.queryByText(copy.review)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
});

it("uses the current tutor roster and keeps the selected order when changing tutors", async () => {
    const user = await setup("ru");
    const radios = within(screen.getByRole("radiogroup")).getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("value"))).toEqual(primaryTutorIds);
    await user.click(button(ru.answer.espresso));
    expect(screen.getByText(ru.answer.espresso)).toBeVisible();
    await user.click(radios[0]);
    await user.keyboard("{ArrowRight}");
    expect(radios[1]).toBeChecked();
    const [name, , style] = galleryCopy.ru.tutors[primaryTutorIds[1]];
    expect(screen.getByRole("img", { name })).toHaveAttribute("data-identity", primaryTutorIds[1]);
    expect(screen.getByText(style)).toBeVisible();
    expect(screen.getByRole("link", { name: ru.try })).toHaveAttribute("href", "#lesson");
    expect(screen.getByText(ru.question.snack)).toBeVisible();
    await user.click(button("A"));
    expect(screen.getByText(ru.review)).toBeVisible();
});
