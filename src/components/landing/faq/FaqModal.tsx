import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { FaqItem } from "./data";

interface FaqModalProps {
    readonly item: FaqItem | null;
    readonly onClose: () => void;
}

export function FaqModal({ item, onClose }: FaqModalProps) {
    const { t } = useTranslation("landing");
    return (
        <Dialog
            open={item !== null}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            {item && (
                <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden rounded-2xl border-white/10 bg-black p-5 sm:max-w-2xl sm:p-8 [&>button]:flex [&>button]:size-11 [&>button]:items-center [&>button]:justify-center">
                    <div className="mb-5 flex shrink-0 items-center gap-3 pr-12">
                        <span
                            aria-hidden="true"
                            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-medium"
                        >
                            {item.userName.charAt(0)}
                        </span>
                        <span className="text-sm text-white/65">
                            {item.featured
                                ? t("faq.fromTeam")
                                : t("faq.asks", { name: item.userName })}
                        </span>
                    </div>
                    <DialogTitle className="shrink-0 text-balance pr-0 text-xl font-bold tracking-tight sm:text-2xl">
                        {t(item.questionKey)}
                    </DialogTitle>
                    <DialogDescription
                        tabIndex={0}
                        className="thin-scroll mt-4 min-h-0 overflow-y-auto whitespace-pre-line pr-2 text-base leading-relaxed text-white/75 focus-visible:ring-1"
                    >
                        {t(item.fullKey)}
                    </DialogDescription>
                </DialogContent>
            )}
        </Dialog>
    );
}
