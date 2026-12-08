// ARCHITECT: карточка слова из реального ответа: термин, перевод на языке объяснений и один пример. Часть речи,
// транскрипции и похожих слов в серверном карточке нет — интерфейс их не выдумывает (§спец. 3).
// ARCHITECT: подпись «Добавлено в словарь» ставит интерфейс, а не модель: сервер уже записал слово в словарь в
// тот же момент, и это факт приложения, а не утверждение модели (§16.2).
// ARCHITECT: карточка матовая и на всю ширину колонки: одна поверхность, пример отделён волосяной линией,
// вложенных подложек нет.

import { useTranslation } from "react-i18next";
import type { ChatVocabWord } from "@/api/chat";
import { cn } from "@/lib/utils";

interface VocabRowProps {
    readonly word: ChatVocabWord | null;
}

const CARD_SHELL = "w-full rounded-2xl border border-white/5 bg-white/[0.02] p-5";
const CARD_LABEL = "text-xs text-[#f0f0f5]/40";
const CARD_TITLE = "text-lg font-medium leading-snug text-[#f0f0f5]";
const CARD_BODY = "text-sm leading-relaxed text-[#f0f0f5]/70";
const CARD_MUTED = "text-xs text-[#f0f0f5]/50";
const HAIRLINE = "border-t border-white/5";

export function VocabRow({ word }: VocabRowProps) {
    const { t } = useTranslation("chat");

    if (word === null) return null;

    return (
        <div className={CARD_SHELL}>
            <p className={CARD_LABEL}>{t("vocabularyCard.newWord")}</p>
            <h3 className={cn(CARD_TITLE, "mt-2")}>{word.term}</h3>

            {word.translation !== "" && <p className={cn(CARD_BODY, "mt-2")}>{word.translation}</p>}

            {word.context !== "" && (
                <div className={cn(HAIRLINE, "mt-4 pt-3")}>
                    <p className={CARD_LABEL}>{t("vocab.example")}</p>
                    <p className={cn(CARD_BODY, "mt-2")}>{word.context}</p>
                </div>
            )}

            <p className={cn(CARD_MUTED, "mt-3")}>{t("vocabularyCard.added")}</p>
        </div>
    );
}
