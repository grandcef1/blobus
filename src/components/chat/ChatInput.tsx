// ARCHITECT: Поле ввода сообщения. Отправка вынесена наружу через onSend: компонент не знает
// про хранилище, поэтому его легко переиспользовать, а заглушка отправки живёт в api/chat.
// ARCHITECT: textarea text-base на телефоне — 16px отключает автозум iOS при фокусе, с md
// возвращаются прежние 14px; кнопки 44px, поле и кнопки выровнены по одной сетке строки. Нижний отступ
// учитывает env(safe-area-inset-bottom).
// ARCHITECT: прикрепление файла убрано целиком: загрузки в контракте чата нет, а кнопка обещала её.
// ARCHITECT: микрофон показывается только там, где браузер умеет распознавание — нерабочей кнопки нет; во время
// записи строка ввода заменяется панелью VoiceRecorder.
// ARCHITECT: быстрых промптов и служебных подсказок нет: поле говорит само за себя, а лишние строки отвлекали.

import { useState, useRef, useEffect } from "react";
import { Send, Mic } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isDictationSupported } from "@/lib/dictation";
import { cn } from "@/lib/utils";
import { VoiceRecorder } from "./VoiceRecorder";

interface ChatInputProps {
    disabled?: boolean;
    onSend?: (text: string) => void;
    /**
     * Вид строки ввода: 'chat' — самостоятельная панель ленты, 'stage' — внутри матовой поверхности сцены,
     * где у поля нет собственной рамки и фона, а фокус подсвечивает только границу поверхности (focus-within).
     */
    variant?: "chat" | "stage";
}

const ACTION_BUTTON =
    "flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";
const MUTED_ACTION = "text-[#f0f0f5]/40 hover:bg-white/[0.06] hover:text-[#f0f0f5]/70";
const SEND_ACTION =
    "bg-[#f0f0f5] text-black hover:bg-[#f0f0f5]/90 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-[#f0f0f5]/20";
// ARCHITECT: в варианте stage внешняя панель не рисуется — поверхность и safe-area даёт композер сцены.
const CONTAINER = {
    chat: "shrink-0 border-t border-white/10 bg-black/80 px-3 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:px-6",
    stage: "shrink-0",
} as const;

export function ChatInput({ disabled = false, onSend, variant = "chat" }: ChatInputProps) {
    const { t } = useTranslation("chat");
    const [message, setMessage] = useState("");
    const [isFocused, setIsFocused] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    // ARCHITECT: поддержка распознавания в течение сессии страницы не меняется: проверка один раз при рендере.
    const canDictate = isDictationSupported();

    const handleSubmit = (text: string = message) => {
        const trimmed = text.trim();
        if (!trimmed || disabled) return;
        onSend?.(trimmed);
        setMessage("");
    };

    const handleRecorded = (text: string) => {
        setIsRecording(false);
        handleSubmit(text);
    };

    // ARCHITECT: в CJK-раскладке Enter подтверждает кандидата IME, а не отправляет сообщение:
    // без проверки isComposing уходил недописанный текст. keyCode 229 нужен для Safari — там
    // compositionend приходит раньше подтверждающего keydown (WebKit bug 165004), и isComposing
    // к этому моменту уже false.
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            handleSubmit();
        }
    };

    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 150)}px`;
        }
    }, [message]);

    return (
        <div className={CONTAINER[variant]}>
            <div
                className={cn(
                    "mx-auto max-w-3xl",
                    variant === "stage" ? "py-1.5 md:py-2" : "py-3 md:py-4"
                )}
            >
                {isRecording ? (
                    <VoiceRecorder onSend={handleRecorded} onCancel={() => setIsRecording(false)} />
                ) : (
                    <div
                        className={cn(
                            "flex items-end gap-2 transition-colors",
                            variant === "stage"
                                ? "px-2 py-0.5"
                                : cn(
                                      "rounded-2xl border px-2 py-1.5",
                                      isFocused
                                          ? "border-white/25 bg-white/[0.06]"
                                          : "border-white/10 bg-white/[0.03]"
                                  )
                        )}
                    >
                        <textarea
                            ref={textareaRef}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            onKeyDown={handleKeyDown}
                            onFocus={() => setIsFocused(true)}
                            onBlur={() => setIsFocused(false)}
                            placeholder={t("input.placeholder")}
                            disabled={disabled}
                            rows={1}
                            aria-label={t("input.inputLabel")}
                            className={cn(
                                "max-h-[150px] flex-1 resize-none bg-transparent py-3 text-base text-[#f0f0f5]",
                                variant === "chat" && "md:text-sm",
                                "placeholder:text-[#f0f0f5]/25 focus:outline-none",
                                disabled && "opacity-50"
                            )}
                        />

                        {canDictate && (
                            <button
                                type="button"
                                onClick={() => setIsRecording(true)}
                                disabled={disabled}
                                aria-label={t("input.startRecording")}
                                className={cn(ACTION_BUTTON, MUTED_ACTION)}
                            >
                                <Mic className="size-4" aria-hidden="true" />
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => handleSubmit()}
                            disabled={!message.trim() || disabled}
                            aria-label={t("input.send")}
                            className={cn(ACTION_BUTTON, SEND_ACTION)}
                        >
                            <Send className="size-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
