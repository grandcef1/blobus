// ARCHITECT: одна правка карточки: «как было» и «как верно» — строки текста с фрагментами семантического цвета,
// следом правило и примеры. Внутри нет вложенных поверхностей: разделы отделяет волосяная линия (HAIRLINE) с
// отступом, а не подложка (§спец. 3). Файл отдельный: карточка-список остаётся короткой, а разметка одной
// правки живёт здесь (одна компонента на файл, §5.2).
// ARCHITECT: цвет значимого состояния продублирован начертанием: неверный фрагмент зачёркнут, верный — жирный:
// без цвета карточка читается так же (§8.2).

import { useTranslation } from "react-i18next";
import type { ChatCorrection } from "@/api/chat";
import { cn } from "@/lib/utils";
import {
    emphasizeExample,
    fragmentText,
    highlightFixed,
    keyForm,
    splitExample,
} from "./correctionText";

interface CorrectionItemProps {
    readonly correction: ChatCorrection;
    /** Реплика ученика: из неё собирается пара «как было — как верно»; null — источника нет. */
    readonly source: string | null;
    /** Уровень A1-A2: под примерами показывается перевод. */
    readonly showTranslation: boolean;
}

const CARD_LABEL = "text-xs text-[#f0f0f5]/40";
const CARD_BODY = "text-sm leading-relaxed text-[#f0f0f5]/70";
const CARD_MUTED = "text-xs text-[#f0f0f5]/50";
const HAIRLINE = "border-t border-white/5";
const SEMANTIC_OK = "text-emerald-300/90";
const SEMANTIC_BAD = "text-red-300/90";
// ARCHITECT: раздел внутри карточки отделяет волосяная линия с отступом — собственной поверхности у него нет.
const SECTION_SEP = cn(HAIRLINE, "mt-3 pt-3");
const WRONG_MARK = cn(SEMANTIC_BAD, "line-through");
const RIGHT_MARK = cn(SEMANTIC_OK, "font-semibold");
const EXAMPLE_STRONG = "font-semibold text-[#f0f0f5]";

export function CorrectionItem({ correction, source, showTranslation }: CorrectionItemProps) {
    const { t } = useTranslation("common");
    // ARCHITECT: «как было» — только фрагмент правки (сервер режет его на значимый кластер), а не вся реплика:
    // срез берётся по смещениям сервера, для старой записи — подстрокой (§ ТЗ-9).
    const before = fragmentText(source, correction);
    // ARCHITECT: первый пример — исправленный вариант фрагмента, остальные (до трёх) идут списком
    // примеров: так одна и та же строка не показывается дважды.
    const corrected = correction.examples[0] ?? null;
    const rest = correction.examples.slice(1, 4);
    const form = keyForm(before, corrected ?? correction.fragment);

    const hasBefore = before !== "";

    return (
        <li className="flex flex-col">
            {hasBefore && (
                <section>
                    <p className={CARD_LABEL}>{t("correction.original")}</p>
                    <p className={cn(CARD_BODY, "mt-1")}>
                        <span className={WRONG_MARK}>{before}</span>
                    </p>
                </section>
            )}

            {corrected !== null && (
                <section className={hasBefore ? SECTION_SEP : undefined}>
                    <p className={CARD_LABEL}>{t("correction.improved")}</p>
                    <p className={cn(CARD_BODY, "mt-1")}>
                        {highlightFixed(before, corrected).map((segment, part) => (
                            <span key={part} className={segment.fixed ? RIGHT_MARK : undefined}>
                                {segment.text}
                            </span>
                        ))}
                    </p>
                </section>
            )}

            <section className={hasBefore || corrected !== null ? SECTION_SEP : undefined}>
                <p className={CARD_LABEL}>{t("correction.rule")}</p>
                <p className={cn(CARD_BODY, "mt-2")}>{correction.rule}</p>
            </section>

            {rest.length > 0 && (
                <section className={SECTION_SEP}>
                    <p className={CARD_LABEL}>{t("correction.examples")}</p>
                    <ul className="mt-2 flex flex-col gap-1.5">
                        {rest.map((example, part) => {
                            const split = splitExample(example, showTranslation);

                            return (
                                <li key={part} className={CARD_MUTED}>
                                    {emphasizeExample(split.text, form).map((segment, at) => (
                                        <span
                                            key={at}
                                            className={segment.strong ? EXAMPLE_STRONG : undefined}
                                        >
                                            {segment.text}
                                        </span>
                                    ))}

                                    {split.translation !== null && (
                                        <span className="mt-0.5 block">{split.translation}</span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </li>
    );
}
