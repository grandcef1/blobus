// ARCHITECT: композер сцены — одна матовая поверхность вокруг существующего ChatInput. Логика отправки,
// IME и распознавания живёт в ChatInput и не дублируется: здесь только вид поверхности, контекстная подсказка
// по expects и safe-area. Фокус меняет только границу поверхности (focus-within), без свечения и теней.

import { useTranslation } from "react-i18next";

import { ChatInput } from "@/components/chat/ChatInput";
import type { StageExpects } from "@/lib/lesson-stage/contract";

export interface StageComposerProps {
    /** Что ждёт сервер от ученика: по нему выбирается подсказка. null — сцены ещё нет. */
    readonly expects: StageExpects | null;
    readonly disabled: boolean;
    readonly onSend: (text: string) => void;
}

/** Режимы, в которых ученик выбирает готовый вариант: тогда уместно напомнить про вопрос репетитору. */
const ASKS_TUTOR: readonly StageExpects[] = ["choice", "gap", "order"];

export function StageComposer({ expects, disabled, onSend }: StageComposerProps) {
    const { t } = useTranslation("chat");
    const canAsk = expects !== null && ASKS_TUTOR.includes(expects);

    return (
        <div className="shrink-0 px-3 pb-[env(safe-area-inset-bottom)] md:px-6">
            <div className="mx-auto max-w-3xl py-3 md:py-4">
                <p className="mb-2 px-1 text-xs text-[#f0f0f5]/40">
                    {t(canAsk ? "input.hintChoice" : "input.hintText")}
                </p>

                <div className="rounded-2xl border border-white/5 bg-white/[0.02] transition-colors focus-within:border-white/15">
                    <ChatInput variant="stage" disabled={disabled} onSend={onSend} />
                </div>
            </div>
        </div>
    );
}
