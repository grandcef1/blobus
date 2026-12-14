import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuthStore } from "@/store/auth";
import { formatUsd } from "@/lib/format";
import { PLANS, type PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/lib/surfaces";
import type { BillingPeriod } from "./data";
import { FeatureTable } from "./FeatureTable";
import { LessonStack } from "./visuals/LessonStack";

interface PricingCardProps {
    planId: PlanId;
    billingPeriod: BillingPeriod;
}
export function PricingCard({ planId, billingPeriod }: PricingCardProps) {
    const { t, i18n } = useTranslation("landing");
    const loggedIn = useAuthStore((state) => state.user !== null);
    const reduced = useReducedMotion();
    const plan = PLANS[planId];
    const annual = billingPeriod === "year" && plan.yearlyPriceUsd > 0;
    const price = annual ? plan.yearlyPriceUsd / 12 : plan.priceUsd;
    return (
        <motion.article
            initial={reduced ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.3 }}
            className={cn(
                "flex flex-col rounded-3xl border p-5 sm:p-8",
                plan.highlighted ? "border-white/25 bg-white/5" : "border-white/10 bg-black"
            )}
        >
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="text-xl font-semibold tracking-tight">
                        {t(`pricing.plans.${planId}.name`)}
                    </h3>
                    <p className="mt-4 flex flex-wrap items-baseline gap-1">
                        <span className="text-4xl font-semibold tracking-tighter tabular-nums sm:text-5xl">
                            {formatUsd(price, i18n.language)}
                        </span>
                        <span className="text-sm text-white/60">{t("pricing.perMonth")}</span>
                    </p>
                </div>
                <LessonStack count={plan.lessonsLimit} />
            </div>
            <p className="mt-3 min-h-5 text-sm text-white/65">
                {annual
                    ? t("pricing.yearlyHint", {
                          price: formatUsd(plan.yearlyPriceUsd, i18n.language),
                      })
                    : t(`pricing.plans.${planId}.billing`)}
            </p>
            <p className="mt-6 min-h-14 text-pretty leading-relaxed text-white/80">
                {t(`pricing.plans.${planId}.description`, {
                    ratio: plan.monthlyLessonsLimit / PLANS.free.monthlyLessonsLimit,
                })}
            </p>
            <FeatureTable planId={planId} />
            <Link
                className={cn(
                    "mt-auto flex min-h-12 items-center justify-center rounded-full text-sm font-medium transition-colors active:opacity-80",
                    FOCUS_RING,
                    plan.highlighted
                        ? "bg-[#f0f0f5] text-black hover:bg-white"
                        : "border border-white/20 hover:border-white/50 hover:bg-white/5"
                )}
                to={loggedIn ? "/app/billing" : "/onboarding"}
            >
                {loggedIn ? t("pricing.manage") : t(`pricing.plans.${planId}.cta`)}
            </Link>
        </motion.article>
    );
}
