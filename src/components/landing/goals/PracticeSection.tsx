import { useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { exercises } from "./exercises";
import "./goals.css";

interface PracticeSectionProps {
    cta: ReactNode;
    onAttempt: (correct: boolean) => void;
}

export function PracticeSection({ cta, onAttempt }: PracticeSectionProps) {
    const { t } = useTranslation("landingGoals");
    const [index, setIndex] = useState(0);
    const [choice, setChoice] = useState<string | null>(null);
    const exampleRef = useRef<HTMLDivElement>(null);
    const { id, example, sentence, options, answer } = exercises[index];
    const solved = choice === answer;

    function choose(word: string) {
        if (solved) return;
        setChoice(word);
        onAttempt(word === answer);
    }

    return (
        <section id="practice" className="landing-block" aria-labelledby="practice-title">
            <h2 className="landing-title" id="practice-title">
                {t("practice.title")}
            </h2>
            <div className="landing-practice-layout mt-8 grid gap-8 md:mt-12">
                <div
                    ref={exampleRef}
                    tabIndex={-1}
                    aria-live="polite"
                    aria-atomic="true"
                    className="scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                    <p className="landing-practice-example" lang="en">
                        {example[0]}{" "}
                        <span className="whitespace-nowrap">
                            <del aria-hidden="true" className="text-white/60 decoration-rose-300">
                                {example[1]}
                            </del>{" "}
                            <ins className="text-emerald-300 no-underline">{example[2]}</ins>
                        </span>{" "}
                        {example[3]}
                    </p>
                    <p className="landing-goals-caption mt-4 max-w-md">
                        {t(`practice.examples.${id}.rule`)}
                    </p>
                </div>
                <div className="min-w-0">
                    <p id="practice-instruction" className="landing-goals-caption">
                        {t("practice.instruction")}
                    </p>
                    <p id="practice-sentence" lang="en" className="landing-practice-sentence mt-3">
                        {sentence[0]}{" "}
                        <span className="landing-practice-gap" data-long={id === "order"}>
                            {choice ? (
                                <span key={choice} data-correct={solved}>
                                    {choice}
                                </span>
                            ) : (
                                <span className="sr-only">___</span>
                            )}
                        </span>{" "}
                        {sentence[1]}
                    </p>
                    <div
                        role="group"
                        aria-labelledby="practice-instruction practice-sentence"
                        className="mt-5 flex flex-wrap gap-2"
                    >
                        {options.map((word) => (
                            <button
                                type="button"
                                lang="en"
                                key={word}
                                className="landing-practice-option"
                                aria-pressed={choice === word}
                                aria-disabled={solved}
                                tabIndex={solved ? -1 : 0}
                                onClick={() => choose(word)}
                            >
                                {word}
                            </button>
                        ))}
                    </div>
                    <p role="status" aria-atomic="true" className="landing-practice-status mt-3">
                        {solved ? (
                            <span className="text-emerald-300">{t("practice.success")}</span>
                        ) : choice ? (
                            <span className="text-rose-200">
                                {t(`practice.examples.${id}.hint`)} {t("practice.retry")}
                            </span>
                        ) : null}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                        {solved && cta}
                        <button
                            type="button"
                            className="landing-practice-next"
                            onClick={() => {
                                setChoice(null);
                                setIndex((index + 1) % exercises.length);
                                exampleRef.current?.focus();
                            }}
                        >
                            {t("practice.next")}
                            <ArrowRight size={20} aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>
        </section>
    );
}
