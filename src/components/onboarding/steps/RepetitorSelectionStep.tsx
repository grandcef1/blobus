import { useTranslation } from "react-i18next";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { TutorGallery } from "@/live/TutorGallery";
import type { BlobatarId } from "@/types/blobatar";

interface RepetitorSelectionStepProps {
    /** Название шага: в мастере — «Цели», в режиме session — «Репетитор». */
    eyebrow?: string;
    /** Персонажи, рекомендованные под выбранную цель: подсказка на карточке, не фильтр. */
    highlightIds?: readonly BlobatarId[];
    selectedId: BlobatarId | null;
    onSelect: (id: BlobatarId) => void;
    onNext: () => void;
    onBack: () => void;
    step: number;
    totalSteps: number;
}

export function RepetitorSelectionStep({
    eyebrow,
    highlightIds,
    selectedId,
    onSelect,
    onNext,
    onBack,
    step,
    totalSteps,
}: RepetitorSelectionStepProps) {
    const { t, i18n } = useTranslation("onboarding");
    return (
        <div className="w-full">
            <StepHeader
                className="mb-4 [&_p:first-child]:hidden [&_h2]:mt-0 [&_p:last-child]:mt-1"
                eyebrow={eyebrow ?? t("repetitor.eyebrow")}
                title={t("repetitor.title")}
                subtitle={t("repetitor.subtitle")}
                step={step}
                totalSteps={totalSteps}
                align="left"
            />
            <TutorGallery
                language={i18n.language}
                initial={selectedId ?? highlightIds?.[0]}
                recommended={highlightIds}
                onChange={onSelect}
                action={t("shell.next")}
                cancel={t("shell.back")}
                onCancel={onBack}
                onChoose={(id) => {
                    onSelect(id);
                    onNext();
                }}
            />
        </div>
    );
}
