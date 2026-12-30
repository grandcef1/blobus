import { useTranslation } from "react-i18next";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SidebarBody } from "./SidebarBody";

interface SidebarDrawerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function SidebarDrawer({ open, onOpenChange }: SidebarDrawerProps) {
    const { t } = useTranslation("dashboard");
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="left"
                aria-describedby={undefined}
                onCloseAutoFocus={(event) => {
                    const trigger = document.querySelector<HTMLElement>("[data-open-navigation]");
                    if (trigger) {
                        event.preventDefault();
                        trigger.focus({ preventScroll: true });
                    }
                }}
                className="app-scene scene-drawer gap-0 border-r border-white/10 p-0"
            >
                <SheetTitle className="sr-only">{t("nav.appMenu")}</SheetTitle>
                <SidebarBody isCollapsed={false} />
            </SheetContent>
        </Sheet>
    );
}
