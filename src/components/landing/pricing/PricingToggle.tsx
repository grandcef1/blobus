import { PLANS } from "@/lib/plans";
// src/components/landing/pricing/PricingToggle.tsx
// ARCHITECT: компактный toggle месяц/год в стиле "pill", размещенный над карточками.
// ARCHITECT: активный элемент подсвечивается белым, что выглядит дороже и профессиональнее.

import { useTranslation } from "react-i18next";
import type { BillingPeriod } from "./data";

interface PricingToggleProps {
    readonly billingPeriod: BillingPeriod;
    readonly onPeriodChange: (period: BillingPeriod) => void;
}

export function PricingToggle({ billingPeriod, onPeriodChange }: PricingToggleProps) {
    const { t } = useTranslation("landing");

    return (
        <div className="flex items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.02] p-1">
            <button
                type="button"
                aria-pressed={billingPeriod === "month"}
                onClick={() => onPeriodChange("month")}
                className={`rounded-full min-h-11 px-4 py-1.5 focus-visible:ring-2 active:opacity-80 text-sm font-medium transition-all duration-300 ${
                    billingPeriod === "month"
                        ? "bg-[#f0f0f5] text-black"
                        : "text-[#f0f0f5]/50 hover:text-[#f0f0f5]"
                }`}
            >
                {t("pricing.month")}
            </button>

            <button
                type="button"
                aria-pressed={billingPeriod === "year"}
                onClick={() => onPeriodChange("year")}
                className={`relative flex items-center gap-2 rounded-full min-h-11 px-4 py-1.5 focus-visible:ring-2 active:opacity-80 text-sm font-medium transition-all duration-300 ${
                    billingPeriod === "year"
                        ? "bg-[#f0f0f5] text-black"
                        : "text-[#f0f0f5]/50 hover:text-[#f0f0f5]"
                }`}
            >
                {t("pricing.year")}
                {billingPeriod === "year" && (
                    <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-bold">
                        {t("pricing.discount", {
                            percent: Math.round(
                                (1 - PLANS.pro.yearlyPriceUsd / (12 * PLANS.pro.priceUsd)) * 100
                            ),
                        })}
                    </span>
                )}
            </button>
        </div>
    );
}
