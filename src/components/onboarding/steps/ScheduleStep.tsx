import { useTranslation } from "react-i18next";
import { ChoiceGroup } from "@/components/onboarding/ChoiceGroup";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { StepNav } from "@/components/onboarding/StepNav";
import { ONBOARDING_STEP_TITLE_KEYS, type SchedulePreference } from "@/types/onboarding";
interface ScheduleStepProps {
    schedule: SchedulePreference | null;
    onUpdate: (schedule: SchedulePreference) => void;
    onNext: () => void;
    onBack: () => void;
    step: number;
    totalSteps: number;
}
const FREQUENCIES = [
    ["daily", "daily"],
    ["every-other-day", "everyOtherDay"],
    ["3-times-week", "threeTimesWeek"],
    ["weekly", "weekly"],
] as const;
const DURATIONS = [
    [15, "schedule.duration.min15.label", "schedule.duration.min15.description"],
    [30, "schedule.duration.min30.label", "schedule.duration.min30.description"],
    [45, "schedule.duration.min45.label", "schedule.duration.min45.description"],
    [60, "schedule.duration.min60.label", "schedule.duration.min60.description"],
] as const;
export function ScheduleStep({
    schedule,
    onUpdate,
    onNext,
    onBack,
    step,
    totalSteps,
}: ScheduleStepProps) {
    const { t } = useTranslation("onboarding");
    const { t: tCommon } = useTranslation("common");
    const current: SchedulePreference = schedule ?? {
        frequency: "daily",
        durationMinutes: 30,
        preferredTimeSlots: [],
    };
    return (
        <div className="mx-auto w-full max-w-xl">
            <StepHeader
                eyebrow={tCommon(ONBOARDING_STEP_TITLE_KEYS.schedule)}
                title={t("schedule.title")}
                subtitle={t("schedule.subtitle")}
                step={step}
                totalSteps={totalSteps}
            />
            <section aria-labelledby="setup-frequency">
                <h2 id="setup-frequency" className="mb-4 text-sm">
                    {t("schedule.frequencyTitle")}
                </h2>
                <ChoiceGroup
                    label={t("schedule.frequencyTitle")}
                    options={FREQUENCIES.map(([id, key]) => ({
                        id,
                        label: t(`schedule.frequency.${key}.label`),
                        description: t(`schedule.frequency.${key}.description`),
                    }))}
                    value={current.frequency}
                    onChange={(frequency) => onUpdate({ ...current, frequency })}
                    className="grid grid-cols-2 gap-3"
                />
            </section>
            <section aria-labelledby="setup-duration" className="mt-6">
                <h2 id="setup-duration" className="mb-4 text-sm">
                    {t("schedule.durationTitle")}
                </h2>
                <ChoiceGroup
                    label={t("schedule.durationTitle")}
                    options={DURATIONS.map(([id, label, description]) => ({
                        id,
                        label: t(label),
                        description: t(description),
                    }))}
                    value={current.durationMinutes}
                    onChange={(durationMinutes) => onUpdate({ ...current, durationMinutes })}
                    className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                />
            </section>
            <StepNav
                onBack={onBack}
                onNext={() => {
                    onUpdate(current);
                    onNext();
                }}
                nextLabel={t("shell.next")}
            />
        </div>
    );
}
