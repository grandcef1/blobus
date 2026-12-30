// ARCHITECT: шаг 5 «Урок» — сводка перед стартом: репетитор, цель, уровень из теста и расписание.
// Кнопка здесь одна: следующее осмысленное действие — первый урок, лишние развилки не нужны.
// ARCHITECT: создание сессии и переход в чат остаются в Onboarding: состояние мастера живёт в одном
// месте, и шаг не знает про маршруты.

import { useTranslation } from "react-i18next";
import { Identity } from "@/live/Identity";
import { galleryCopy, galleryLocale } from "@/live/galleryCopy";
import { StepCard } from "@/components/onboarding/StepCard";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { StepNav } from "@/components/onboarding/StepNav";
import { primaryTutor } from "@/live/profiles";

import type { OnboardingData, SchedulePreference } from "@/types/onboarding";
import { ONBOARDING_STEP_TITLE_KEYS } from "@/types/onboarding";

interface LessonStepProps {
    data: OnboardingData;
    onNext: () => void;
    onBack: () => void;
    step: number;
    totalSteps: number;
}

const FREQUENCY_LABEL_KEYS = {
    daily: "lesson.frequency.daily",
    "every-other-day": "lesson.frequency.everyOtherDay",
    "3-times-week": "lesson.frequency.threeTimesWeek",
    weekly: "lesson.frequency.weekly",
} as const satisfies Record<SchedulePreference["frequency"], string>;

export function LessonStep({ data, onNext, onBack, step, totalSteps }: LessonStepProps) {
    const { t, i18n } = useTranslation("onboarding");
    const { t: tCommon } = useTranslation("common");
    const tutorId = primaryTutor(data.blobatarId);
    const [name, , style] = galleryCopy[galleryLocale(i18n.language)].tutors[tutorId];

    const describeSchedule = (schedule: SchedulePreference | null): string =>
        schedule === null
            ? t("lesson.scheduleNotSelected")
            : t("lesson.scheduleValue", {
                  frequency: t(FREQUENCY_LABEL_KEYS[schedule.frequency]),
                  minutes: schedule.durationMinutes,
              });

    const rows = [
        {
            id: "mode",
            label: t("lesson.goalLabel"),
            value: data.learningMode
                ? t(`modes.${data.learningMode}.title`)
                : t("lesson.goalNotSelected"),
        },
        {
            id: "level",
            label: t("lesson.levelLabel"),
            value: data.englishLevel ?? t("lesson.levelUnknown"),
        },
        {
            id: "schedule",
            label: t("lesson.scheduleLabel"),
            value: describeSchedule(data.schedule),
        },
    ];

    return (
        <div className="mx-auto w-full max-w-xl">
            <StepHeader
                eyebrow={tCommon(ONBOARDING_STEP_TITLE_KEYS.lesson)}
                title={t("lesson.title")}
                subtitle={t("lesson.subtitle")}
                step={step}
                totalSteps={totalSteps}
            />

            <StepCard className="flex flex-col gap-4">
                <div className="setup-summary-tutor">
                    <Identity id={tutorId} scripted state="waiting" name={name} />
                    <div>
                        <h2>{name}</h2>
                        <p>{style}</p>
                    </div>
                </div>

                <dl className="flex flex-col gap-3 border-t border-white/5 pt-4 text-sm">
                    {rows.map((row) => (
                        <div key={row.id} className="flex items-baseline justify-between gap-4">
                            <dt className="text-[#f0f0f5]/50">{row.label}</dt>
                            <dd className="text-right text-[#f0f0f5]">{row.value}</dd>
                        </div>
                    ))}
                </dl>
            </StepCard>

            <StepNav onBack={onBack} onNext={onNext} nextLabel={t("lesson.start")} />
        </div>
    );
}
