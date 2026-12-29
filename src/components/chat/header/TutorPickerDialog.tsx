import { useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { TutorGallery } from "@/live/TutorGallery";

interface TutorPickerDialogProps {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly currentTutorId: string;
    readonly onConfirm: (tutorId: string) => Promise<void>;
    readonly triggerRef?: RefObject<HTMLButtonElement | null>;
}

export function TutorPickerDialog({
    open,
    onOpenChange,
    currentTutorId,
    onConfirm,
    triggerRef,
}: TutorPickerDialogProps) {
    const { t, i18n } = useTranslation("chat");
    const [busy, setBusy] = useState(false);

    const confirm = async (id: string) => {
        if (busy || id === currentTutorId) return;
        setBusy(true);
        try {
            await onConfirm(id);
            onOpenChange(false);
        } catch {
            // The session action displays the error toast. Keep the selection for retry.
        } finally {
            setBusy(false);
        }
    };
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                aria-describedby={undefined}
                className="max-w-5xl max-h-[92dvh] overflow-y-auto rounded-[30px] bg-[#101014] p-0"
                onCloseAutoFocus={(event) => {
                    if (!triggerRef?.current) return;
                    event.preventDefault();
                    triggerRef.current.focus();
                }}
            >
                <DialogTitle className="sr-only">
                    {triggerRef ? t("tutorSwitch.title") : t("settings.tutor")}
                </DialogTitle>
                <TutorGallery
                    language={i18n.language}
                    initial={currentTutorId}
                    disabledId={currentTutorId}
                    action={triggerRef ? t("tutorSwitch.confirm") : t("rename.submit")}
                    cancel={t("confirm.cancel")}
                    onCancel={() => onOpenChange(false)}
                    busy={busy}
                    onChoose={confirm}
                />
            </DialogContent>
        </Dialog>
    );
}
