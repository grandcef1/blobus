import { useTranslation } from "react-i18next";
import { PLANS, type PlanId } from "@/lib/plans";
interface FeatureTableProps {
    planId: PlanId;
}
export function FeatureTable({ planId }: FeatureTableProps) {
    const { t } = useTranslation("landing");
    const plan = PLANS[planId];
    const rows = [
        [t("pricing.features.monthly"), plan.monthlyLessonsLimit],
        [t("pricing.features.daily"), plan.lessonsLimit],
        [t("pricing.features.messages"), plan.messagesLimit],
        [
            t("pricing.features.voice"),
            t(
                plan.featureKeys.includes("voice")
                    ? "pricing.features.premium"
                    : "pricing.features.standard"
            ),
        ],
    ] as const;
    return (
        <dl className="mb-7 mt-5 divide-y divide-white/10 border-y border-white/10">
            {rows.map(([label, value]) => (
                <div
                    key={label}
                    className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm"
                >
                    <dt className="text-white/65">{label}</dt>
                    <dd className="text-right font-medium tabular-nums">{value}</dd>
                </div>
            ))}
        </dl>
    );
}
