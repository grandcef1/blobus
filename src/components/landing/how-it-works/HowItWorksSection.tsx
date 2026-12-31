import { useState, type ReactNode } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { galleryCopy, galleryLocale } from "@/live/galleryCopy";
import type { PrimaryTutorId } from "@/live/profiles";
import { Identity } from "@/live/Identity";
import { sample } from "./sample";
import "./lesson-story.css";

const steps = ["question", "answer", "feedback", "transfer", "summary"] as const;
const notes = ["situation", "freedom", "reason", "prompt", "challenge"] as const;
const { first, subject, second, independent } = sample;

interface Props {
    tutorId: PrimaryTutorId;
    cta: ReactNode;
}

export function HowItWorksSection({ tutorId, cta }: Props) {
    const { t, i18n } = useTranslation("landing");
    const [index, setIndex] = useState(0);
    const step = steps[index];
    const tutor = galleryCopy[galleryLocale(i18n.language)].tutors[tutorId][0];
    const summary = step === "summary";

    return (
        <section
            id="how-it-works"
            className="landing-block lesson-story"
            aria-labelledby="story-title"
        >
            <h2 className="landing-title" id="story-title">
                {t("howItWorks.title")}
            </h2>
            <p className="story-subtitle">{t("howItWorks.subtitle")}</p>
            <div className="story-steps" role="group" aria-labelledby="story-title">
                {steps.map((key, i) => (
                    <button
                        type="button"
                        key={key}
                        aria-current={step === key ? "step" : undefined}
                        aria-controls="story-scene"
                        onClick={() => setIndex(i)}
                    >
                        <span className="story-count" aria-hidden="true">
                            {i + 1}
                        </span>
                        <span className="max-md:sr-only">{t(`howItWorks.${key}`)}</span>
                    </button>
                ))}
            </div>
            <div id="story-scene" aria-live="polite" aria-atomic="true">
                <div className="story-frame" key={step}>
                    <div className="story-context">
                        <h3>{summary ? t("howItWorks.example") : t(`howItWorks.${step}`)}</h3>
                        <p>{t(`howItWorks.${notes[index]}`)}</p>
                    </div>
                    {summary ? (
                        <dl className="story-result">
                            <dt>{t("howItWorks.success")}</dt>
                            <dd lang="en">{independent}</dd>
                            <dt>{t("howItWorks.improve")}</dt>
                            <dd lang="en">
                                I <del>build</del> <ins>built</ins> {subject}
                            </dd>
                            <dt>{t("howItWorks.nextStep")}</dt>
                            <dd lang="en">{sample.next}</dd>
                        </dl>
                    ) : (
                        <div className="story-transcript">
                            <div className="story-speaker">
                                <div aria-hidden="true" className="story-portrait">
                                    <Identity
                                        id={tutorId}
                                        state={step === "feedback" ? "explaining" : "speaking"}
                                        scripted
                                    />
                                </div>
                                {tutor}
                            </div>
                            <p lang="en">{step === "transfer" ? second : first}</p>
                            {step !== "question" && (
                                <>
                                    <div className="story-speaker">{t("howItWorks.you")}</div>
                                    <p lang="en">
                                        {step === "transfer" ? (
                                            independent
                                        ) : step === "feedback" ? (
                                            <>
                                                I <del>build</del> <ins>built</ins> {subject}
                                            </>
                                        ) : (
                                            `I build ${subject}`
                                        )}
                                    </p>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
            <div className="story-actions">
                <button
                    className="story-advance"
                    type="button"
                    onClick={() => setIndex((index + 1) % steps.length)}
                >
                    {summary ? <RotateCcw size={17} aria-hidden /> : null}
                    {summary ? t("howItWorks.reset") : t("howItWorks.next")}
                    {summary ? null : <ArrowRight size={18} aria-hidden />}
                </button>
                {summary && cta}
            </div>
        </section>
    );
}
