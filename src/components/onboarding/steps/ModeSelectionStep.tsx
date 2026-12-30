import { Check, ArrowRight, Briefcase, MessageCircle, BookOpen, Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { StepNav } from "@/components/onboarding/StepNav";
import { MOCK_LEARNING_MODES } from "@/api/mocks/repetitors";
import { ONBOARDING_STEP_TITLE_KEYS, type LearningMode } from "@/types/onboarding";
interface ModeSelectionStepProps {
    selectedMode: LearningMode | null;
    onSelect: (mode: LearningMode) => void;
    onNext: () => void;
    onBack: () => void;
    step: number;
    totalSteps: number;
}
const MODE_ICONS = {
    interview: Briefcase,
    speaking: MessageCircle,
    grammar: BookOpen,
    general: Globe,
};
export function ModeSelectionStep({
    selectedMode,
    onSelect,
    onNext,
    onBack,
    step,
    totalSteps,
}: ModeSelectionStepProps) {
    const { t } = useTranslation("onboarding");
    const { t: tCommon } = useTranslation("common");
    return (
        <div className="mx-auto w-full max-w-3xl">
            <StepHeader
                eyebrow={tCommon(ONBOARDING_STEP_TITLE_KEYS.goals)}
                title={t("goals.title")}
                subtitle={t("goals.subtitle")}
                step={step}
                totalSteps={totalSteps}
            />
            <div className="setup-mode-list" role="radiogroup" aria-label={t("goals.title")}>
                {MOCK_LEARNING_MODES.map((mode, index) => {
                    const Icon = MODE_ICONS[mode.id];
                    const checked = selectedMode === mode.id;
                    return (
                        <button
                            key={mode.id}
                            type="button"
                            className="setup-mode"
                            role="radio"
                            aria-checked={checked}
                            tabIndex={checked || (!selectedMode && index === 0) ? 0 : -1}
                            onClick={() => onSelect(mode.id)}
                            onKeyDown={(event) => {
                                const delta =
                                    event.key === "ArrowDown" || event.key === "ArrowRight"
                                        ? 1
                                        : event.key === "ArrowUp" || event.key === "ArrowLeft"
                                          ? -1
                                          : 0;
                                if (!delta && event.key !== "Home" && event.key !== "End") return;
                                event.preventDefault();
                                const next =
                                    event.key === "Home"
                                        ? 0
                                        : event.key === "End"
                                          ? MOCK_LEARNING_MODES.length - 1
                                          : (index + delta + MOCK_LEARNING_MODES.length) %
                                            MOCK_LEARNING_MODES.length;
                                onSelect(MOCK_LEARNING_MODES[next].id);
                                (
                                    event.currentTarget.parentElement?.children[
                                        next
                                    ] as HTMLButtonElement
                                )?.focus();
                            }}
                        >
                            <Icon aria-hidden="true" />
                            <span>
                                <span className="setup-mode-title">
                                    {t(`modes.${mode.id}.title`)}
                                </span>
                                <span className="setup-mode-description">
                                    {t(`modes.${mode.id}.description`)}
                                </span>
                            </span>
                            {checked ? (
                                <Check size={18} aria-hidden="true" />
                            ) : (
                                <ArrowRight size={18} aria-hidden="true" />
                            )}
                        </button>
                    );
                })}
            </div>
            <StepNav
                onBack={onBack}
                onNext={onNext}
                nextLabel={t("shell.next")}
                disabled={!selectedMode}
            />
        </div>
    );
}
