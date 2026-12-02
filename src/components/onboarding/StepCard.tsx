// ARCHITECT: карточка шага — матовая поверхность лендинга (border-white/5, bg-white/[0.03]) и его
// радиус; glass не применяется. Токены тела и радиуса — из onboardingSurface, форма leaf — из surfaces.ts.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LEAF_RADIUS } from "@/lib/surfaces";
import { WIZARD_CARD, WIZARD_CARD_RADIUS } from "@/components/shared/onboardingSurface";

interface StepCardProps {
    children: ReactNode;
    className?: string;
    /** leaf — форма карточки welcome, card — стандартная для сеток и форм. */
    shape?: "card" | "leaf";
}

export function StepCard({ children, className, shape = "card" }: StepCardProps) {
    return (
        <div
            className={cn(
                WIZARD_CARD,
                shape === "leaf" ? LEAF_RADIUS : WIZARD_CARD_RADIUS,
                "p-6",
                className
            )}
        >
            {children}
        </div>
    );
}
