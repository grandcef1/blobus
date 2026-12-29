import type { RefObject } from "react";
import { TutorPickerDialog } from "@/components/chat/header/TutorPickerDialog";

interface TutorSwitchDialogProps {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
    readonly currentTutorId: string;
    readonly onConfirm: (tutorId: string) => Promise<void>;
    /** Кнопка смены: на неё возвращается фокус при закрытии. */
    readonly triggerRef: RefObject<HTMLButtonElement | null>;
}

export function TutorSwitchDialog(props: TutorSwitchDialogProps) {
    return <TutorPickerDialog {...props} />;
}
