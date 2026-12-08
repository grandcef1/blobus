// ARCHITECT: композер сцены — одна матовая поверхность вокруг существующего ChatInput. Логика отправки,
// IME и распознавания живёт в ChatInput и не дублируется: здесь только вид поверхности и safe-area.
// ARCHITECT: служебных подсказок нет — поле говорит само за себя; фокус меняет только границу поверхности
// (focus-within), без свечения и теней.

import { ChatInput } from "@/components/chat/ChatInput";

export interface StageComposerProps {
    readonly disabled: boolean;
    readonly onSend: (text: string) => void;
}

export function StageComposer({ disabled, onSend }: StageComposerProps) {
    return (
        <div className="shrink-0 px-3 pb-[env(safe-area-inset-bottom)] md:px-6">
            <div className="mx-auto max-w-3xl py-3 md:py-4">
                <div className="rounded-2xl border border-white/5 bg-white/[0.02] transition-colors focus-within:border-white/15">
                    <ChatInput variant="stage" disabled={disabled} onSend={onSend} />
                </div>
            </div>
        </div>
    );
}
