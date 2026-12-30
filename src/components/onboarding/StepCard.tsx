import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
interface StepCardProps {
    children: ReactNode;
    className?: string;
    shape?: "card" | "leaf";
}
export function StepCard({ children, className }: StepCardProps) {
    return <div className={cn("setup-card", className)}>{children}</div>;
}
