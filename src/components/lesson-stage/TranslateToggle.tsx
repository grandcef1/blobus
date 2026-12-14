// ARCHITECT: перевод по кнопке: перевод скрыт, пока ученик его не запросит — и в реплике, и в карточке задания
// (§ ТЗ-18). Состояние привязано к тексту перевода: смена задания сбрасывает открытость без эффекта.

import { Languages, ChevronDown } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface TranslateToggleProps {
    /** Перевод задания: показывается по клику. */
    readonly text: string;
}

/** Тихая текстовая кнопка «Перевод»: тач-таргет не меньше 44 px, без заливки. */
const TOGGLE =
    "group inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs font-medium text-[#f0f0f5]/60 transition-colors hover:text-white aria-expanded:text-[#f0f0f5]/90 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";
const TRANSLATION = "mb-2 max-w-prose text-pretty text-sm leading-relaxed text-[#f0f0f5]/70";

export function TranslateToggle({ text }: TranslateToggleProps) {
    const { t } = useTranslation("chat");
    const [state, setState] = useState<{ readonly text: string; readonly open: boolean }>({
        text,
        open: false,
    });
    // ARCHITECT: смена текста задания — новый перевод: открытость прежнего к нему не относится.
    const open = state.text === text ? state.open : false;

    return (
        <div>
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setState({ text, open: !open })}
                className={TOGGLE}
            >
                <Languages size={15} strokeWidth={1.6} aria-hidden="true" />
                {t("card.translate")}
                <ChevronDown
                    size={13}
                    aria-hidden="true"
                    className="motion-safe:transition-transform group-aria-expanded:rotate-180"
                />
            </button>
            {open && <p className={TRANSLATION}>{text}</p>}
        </div>
    );
}
