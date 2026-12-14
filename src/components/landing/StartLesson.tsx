import { useTranslation } from "react-i18next";
import { PRIMARY_BUTTON, FOCUS_RING } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { AuthAwareCta } from "./AuthAwareCta";
const action = cn(PRIMARY_BUTTON, FOCUS_RING, "min-h-12 px-4 lg:px-6 active:opacity-80");
export function StartLesson() {
    const { t } = useTranslation("common");
    return (
        <AuthAwareCta variant="text" className={action}>
            <Link className={action} to="/onboarding">
                {t("actions.startFree")}
                <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
        </AuthAwareCta>
    );
}
