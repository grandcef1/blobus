// ARCHITECT: карточка исправления по спецификации: сверху «как было» (семантическим цветом только неверный
// фрагмент), ниже «как верно» (семантическим цветом только исправленный фрагмент), затем правило и примеры.
// Внутри нет вложенных поверхностей: разделы отделяет волосяная линия (HAIRLINE) с отступом (§спец. 3).
// Разбор строк живёт в correctionText.ts, разметка одной правки — в CorrectionItem.tsx: файл
// экспортирует только компонент (react-refresh/only-export-components).

import { useTranslation } from "react-i18next";
import type { ChatCorrection } from "@/api/chat";
import type { EnglishLevel } from "@/types/onboarding";
import { TRANSLATED_LEVELS } from "./correctionText";
import { CorrectionItem } from "./CorrectionItem";

interface CorrectionsRowProps {
    readonly corrections: readonly ChatCorrection[];
    /** Реплика ученика: из неё собирается пара «как было — как верно»; null — источника нет. */
    readonly source: string | null;
    /** Уровень ученика: на A1-A2 под примерами показывается перевод. */
    readonly level: EnglishLevel | null;
}

const CARD_SHELL = "w-full rounded-2xl border border-white/5 bg-white/[0.02] p-5";
const CARD_LABEL = "text-xs text-[#f0f0f5]/40";

export function CorrectionsRow({ corrections, source, level }: CorrectionsRowProps) {
    const { t } = useTranslation("common");

    if (corrections.length === 0) return null;

    const showTranslation = level !== null && TRANSLATED_LEVELS.includes(level);

    return (
        <div className={CARD_SHELL}>
            <p className={CARD_LABEL}>{t("correction.title")}</p>

            <ul className="mt-3 flex flex-col gap-4">
                {corrections.map((correction, index) => (
                    <CorrectionItem
                        key={index}
                        correction={correction}
                        source={source}
                        showTranslation={showTranslation}
                    />
                ))}
            </ul>
        </div>
    );
}
