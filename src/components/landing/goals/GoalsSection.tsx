import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { MOCK_LEARNING_MODES } from "@/api/mocks/repetitors";
import type { LearningMode } from "@/types/onboarding";
import "./goals.css";

interface GoalsSectionProps {
    mode: LearningMode;
    onModeChange: (mode: LearningMode) => void;
    renderCta: (label: string) => ReactNode;
}

export function GoalsSection({ mode, onModeChange, renderCta }: GoalsSectionProps) {
    const { t } = useTranslation("landingGoals");
    return (
        <section id="goals" aria-labelledby="goals-title" className="landing-block">
            <h2 className="landing-title" id="goals-title">
                {t("goals.title")}
            </h2>
            <div className="landing-goals-layout mt-8 grid gap-8 md:mt-12">
                <div role="radiogroup" aria-labelledby="goals-title" className="self-start">
                    {MOCK_LEARNING_MODES.map(({ id }) => (
                        <label key={id} className="landing-goal-choice">
                            <input
                                type="radio"
                                name="lesson-goal"
                                className="sr-only peer"
                                checked={mode === id}
                                onChange={() => onModeChange(id)}
                            />
                            <span className="flex min-h-14 items-center justify-between gap-3 py-3 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white">
                                {t(`goals.modes.${id}.label`)}
                                <ArrowRight
                                    size={22}
                                    aria-hidden="true"
                                    className={id === mode ? "shrink-0" : "invisible shrink-0"}
                                />
                            </span>
                        </label>
                    ))}
                </div>
                <div className="flex flex-col items-start gap-6">
                    <p className="landing-goals-caption">{t("goals.example")}</p>
                    <div aria-live="polite" aria-atomic="true" className="grid">
                        {MOCK_LEARNING_MODES.map(({ id }) => (
                            <div
                                key={id}
                                aria-hidden={id !== mode}
                                className="landing-goal-example"
                            >
                                <p lang="en" className="landing-goal-prompt">
                                    {t(`goals.modes.${id}.prompt`)}
                                </p>
                                <p className="landing-goals-caption mt-4 max-w-lg">
                                    {t(`goals.modes.${id}.task`)}
                                </p>
                            </div>
                        ))}
                    </div>
                    {renderCta(t(`goals.modes.${mode}.cta`))}
                </div>
            </div>
            <div className="landing-goals-layout mt-8 grid gap-2 border-t border-white/15 pt-6 md:mt-12 md:gap-8">
                <h3 className="text-xl font-medium leading-snug">{t("goals.startTitle")}</h3>
                <p className="landing-goals-caption">{t("goals.start")}</p>
            </div>
        </section>
    );
}
