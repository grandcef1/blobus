import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PLAN_ORDER } from "@/lib/plans";
import { PricingToggle } from "./PricingToggle";
import { PricingCard } from "./PricingCard";
import type { BillingPeriod } from "./data";

export function PricingSection() {
    const [period, setPeriod] = useState<BillingPeriod>("month");
    const { t } = useTranslation("landing");
    return (
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <header className="mb-10 flex flex-wrap items-end justify-between gap-6">
                <div>
                    <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
                        {t("pricing.title")}
                    </h2>
                    <p className="mt-4 max-w-xl leading-relaxed text-white/65 md:text-lg">
                        {t("pricing.subtitle")}
                    </p>
                </div>
                <PricingToggle billingPeriod={period} onPeriodChange={setPeriod} />
            </header>
            <div className="grid gap-5 md:grid-cols-2">
                {PLAN_ORDER.map((id) => (
                    <PricingCard key={id} planId={id} billingPeriod={period} />
                ))}
            </div>
        </section>
    );
}
