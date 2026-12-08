// ARCHITECT: смена репетитора в конце урока. Список — общий каталог блобатаров (имена и порядок не копируются),
// текущий репетитор отмечен и недоступен. Диалог построен на существующем overlay-примитиве ui/dialog:
// ловушка фокуса, Esc и возврат фокуса — из Radix, фокус возвращается на кнопку смены через onCloseAutoFocus.

import { useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { BlobatarAvatar } from "@/components/shared/BlobatarAvatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { GHOST_BUTTON, PRIMARY_BUTTON, SELECTED_FILL } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

interface TutorSwitchDialogProps {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly currentTutorId: string;
    readonly onConfirm: (tutorId: string) => Promise<void>;
    /** Кнопка смены: на неё возвращается фокус при закрытии. */
    readonly triggerRef: RefObject<HTMLButtonElement | null>;
}

const RADIO =
    "flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]";

export function TutorSwitchDialog({
    open,
    onOpenChange,
    currentTutorId,
    onConfirm,
    triggerRef,
}: TutorSwitchDialogProps) {
    const { t } = useTranslation("chat");
    const [selectedId, setSelectedId] = useState(currentTutorId);
    const [focusId, setFocusId] = useState(currentTutorId);
    const [lastOpen, setLastOpen] = useState(open);
    const [busy, setBusy] = useState(false);
    const refs = useRef(new Map<string, HTMLButtonElement | null>());

    // ARCHITECT: текущий репетитор в выборе не участвует: он отмечен и disabled, стрелки его пропускают.
    const selectable = MOCK_BLOBATARS.filter((blobatar) => blobatar.id !== currentTutorId);

    // ARCHITECT: выбор сбрасывается на текущего репетитора при каждом открытии — как в TutorPickerDialog,
    // иначе после отмены в диалоге остался бы несохранённый выбор.
    if (lastOpen !== open) {
        setLastOpen(open);
        if (open) {
            setSelectedId(currentTutorId);
            setFocusId(selectable[0]?.id ?? currentTutorId);
        }
    }

    const move = (direction: 1 | -1): void => {
        if (selectable.length === 0) return;

        const index = selectable.findIndex((blobatar) => blobatar.id === focusId);
        const next = selectable[(index + direction + selectable.length) % selectable.length];

        if (next === undefined) return;

        setFocusId(next.id);
        refs.current.get(next.id)?.focus();
    };

    // ARCHITECT: radiogroup с roving tabindex: стрелки двигают выбор по кругу (§8.2), Enter/Space выбирает.
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.key === "ArrowDown" || event.key === "ArrowRight") {
            event.preventDefault();
            move(1);
        } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
            event.preventDefault();
            move(-1);
        }
    };

    const confirm = async (): Promise<void> => {
        if (busy || selectedId === currentTutorId) return;

        setBusy(true);
        try {
            await onConfirm(selectedId);
            onOpenChange(false);
        } catch {
            // ARCHITECT: ошибку показывает вызывающий существующим тостом; диалог остаётся открытым.
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                aria-describedby={undefined}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    triggerRef.current?.focus();
                }}
            >
                <DialogTitle>{t("tutorSwitch.title")}</DialogTitle>

                <div
                    role="radiogroup"
                    aria-label={t("tutorSwitch.title")}
                    onKeyDown={onKeyDown}
                    className="mt-4 flex flex-col gap-1"
                >
                    {MOCK_BLOBATARS.map((blobatar) => {
                        const isCurrent = blobatar.id === currentTutorId;
                        const isSelected = blobatar.id === selectedId;

                        return (
                            <button
                                key={blobatar.id}
                                ref={(node) => {
                                    refs.current.set(blobatar.id, node);
                                }}
                                type="button"
                                role="radio"
                                aria-checked={isCurrent || isSelected}
                                disabled={isCurrent}
                                tabIndex={blobatar.id === focusId ? 0 : -1}
                                onClick={() => {
                                    setSelectedId(blobatar.id);
                                    setFocusId(blobatar.id);
                                }}
                                className={cn(
                                    RADIO,
                                    isSelected
                                        ? cn(SELECTED_FILL, "text-[#f0f0f5]")
                                        : "text-[#f0f0f5]/70 hover:bg-white/5",
                                    isCurrent && "cursor-default opacity-60"
                                )}
                            >
                                <BlobatarAvatar
                                    id={blobatar.id}
                                    animated={false}
                                    className="size-6 bg-white/5"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate">{blobatar.name}</span>
                                    <span className="block truncate text-xs text-[#f0f0f5]/40">
                                        {blobatar.persona.traits[0]}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="ghost"
                        className={GHOST_BUTTON}
                        onClick={() => onOpenChange(false)}
                    >
                        {t("confirm.cancel")}
                    </Button>
                    <Button
                        type="button"
                        disabled={busy || selectedId === currentTutorId}
                        className={PRIMARY_BUTTON}
                        onClick={() => void confirm()}
                    >
                        {t("tutorSwitch.confirm")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
