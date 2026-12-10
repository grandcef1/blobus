// ARCHITECT: перевод по кнопке: перевод скрыт, пока ученик его не запросит — и в реплике, и в карточке задания
// (§ ТЗ-18). Состояние привязано к тексту перевода: смена задания сбрасывает открытость без эффекта.

import { useState } from "react";
import { useTranslation } from "react-i18next";

interface TranslateToggleProps {
    /** Перевод задания: показывается по клику. */
    readonly text: string;
}

/** Тихая текстовая кнопка «Перевод»: тач-таргет не меньше 44 px, без заливки. */
const TOGGLE =
    "min-h-11 px-1 text-xs text-[#f0f0f5]/50 transition-colors hover:text-[#f0f0f5]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";
const TRANSLATION = "mt-1 text-xs leading-relaxed text-[#f0f0f5]/60";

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
                {t("card.translate")}
            </button>
            {open && <p className={TRANSLATION}>{text}</p>}
        </div>
    );
}
