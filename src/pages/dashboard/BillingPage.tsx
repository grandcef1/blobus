// ARCHITECT: страница только собирает секции: данные приходят из query-хуков, действия — из мутаций,
// поэтому экран не знает ни об api-слое, ни о мок-режиме.
// ARCHITECT: загрузка показывается скелетоном раскладки, отказ загрузки — общим ErrorState с повтором:
// пустой экран при сбое читается как поломка приложения.

import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { getPlanLimits } from "@/api/billing";
import {
    CHROME_GLASS,
    CHROME_PANEL_RADIUS,
    CHROME_SECTION_FRAME,
} from "@/components/shared/chromeSurface";
import { ErrorState } from "@/components/shared/ErrorState";
import { CurrentPlanCard } from "@/components/billing/CurrentPlanCard";
import { InvoicesList } from "@/components/billing/InvoicesList";
import { PastDueBanner } from "@/components/billing/PastDueBanner";
import { UsageMeter } from "@/components/billing/UsageMeter";
import { BillingSkeleton } from "@/components/dashboard/skeletons/BillingSkeleton";
import { useBillingMutations } from "@/hooks/queries/billing/useBillingMutations";
import { useInvoices } from "@/hooks/queries/billing/useInvoices";
import { useSubscription } from "@/hooks/queries/billing/useSubscription";
import { PLAN_ORDER } from "@/lib/plans";
import { cn } from "@/lib/utils";

// ARCHITECT: панель разработки подключается условно: в прод-сборке ветка import.meta.env.DEV
// статически ложна, поэтому и её чанк в бандл не попадает.
const DevBillingPanel = import.meta.env.DEV
    ? lazy(() =>
          import("@/components/billing/DevBillingPanel").then((module) => ({
              default: module.DevBillingPanel,
          }))
      )
    : null;

export function BillingPage() {
    const { t } = useTranslation("billing");
    const subscription = useSubscription();
    const invoices = useInvoices();
    const mutations = useBillingMutations();

    if (subscription.isError || invoices.isError) {
        return (
            <div className={cn(CHROME_SECTION_FRAME, CHROME_GLASS, CHROME_PANEL_RADIUS)}>
                <div className="mx-auto max-w-3xl">
                    <ErrorState
                        title={t("errors.title")}
                        description={t("errors.description")}
                        retryLabel={t("errors.retry")}
                        onRetry={() => {
                            void subscription.refetch();
                            void invoices.refetch();
                        }}
                    />
                </div>
            </div>
        );
    }

    if (!subscription.isSuccess || !invoices.isSuccess) return <BillingSkeleton />;

    const current = subscription.data;
    // ARCHITECT: одно ожидание на все действия: две одновременные операции над подпиской
    // конфликтовали бы друг с другом, поэтому кнопки блокируются целиком.
    const isPending = Object.values(mutations).some((mutation) => mutation.isPending);

    return (
        <div className={cn(CHROME_SECTION_FRAME, CHROME_GLASS, CHROME_PANEL_RADIUS)}>
            <div className="mx-auto max-w-3xl space-y-4">
                <h1 className="text-xl font-semibold text-[#f0f0f5]">{t("page.title")}</h1>

                {current.status === "past_due" && (
                    <PastDueBanner
                        onRetry={() => mutations.retry.mutate()}
                        isPending={mutations.retry.isPending}
                    />
                )}

                <CurrentPlanCard
                    subscription={current}
                    isPending={isPending}
                    actions={{
                        upgrade: () => mutations.checkout.mutate(),
                        payNow: () => mutations.convert.mutate(),
                        retry: () => mutations.retry.mutate(),
                        cancel: () => mutations.cancel.mutate(),
                        resume: () => mutations.resume.mutate(),
                        downgrade: () => mutations.downgrade.mutate(),
                        undoDowngrade: () => mutations.undoDowngrade.mutate(),
                    }}
                />

                {/* ARCHITECT: честные лимиты планов: квота выражена в уроках и сообщениях, токены пользователю не
                    показываются. Числа читает api-слой (getPlanLimits) из того же каталога, что и server/billing.ts
                    PLAN_LIMITS, поэтому страница и сервер не расходятся (§ ТЗ-15). */}
                <section className="rounded-2xl bg-[#111113] p-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                        {PLAN_ORDER.map((planId) => {
                            const limits = getPlanLimits(planId);

                            return (
                                <div key={planId} className="rounded-xl border border-white/10 p-4">
                                    <p className="text-sm font-medium text-[#f0f0f5]/80">
                                        {t(
                                            planId === "free" ? "plans.free.name" : "plans.pro.name"
                                        )}
                                    </p>
                                    <ul className="mt-3 space-y-1 text-xs text-[#f0f0f5]/60">
                                        <li>{t(planId === "free" ? "free.daily" : "pro.daily")}</li>
                                        <li>
                                            {t(planId === "free" ? "free.monthly" : "pro.monthly")}
                                        </li>
                                    </ul>
                                    {/* ARCHITECT: цену показывает только платный план — ноль центов значит
                                        «цена не задана», а не «0». */}
                                    {limits.priceCents > 0 && (
                                        <p className="mt-3 text-sm tabular-nums text-[#f0f0f5]/70">
                                            {t("pro.price")}
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </section>

                <UsageMeter usage={current.usage} />
                <InvoicesList invoices={invoices.data} />

                {DevBillingPanel !== null && (
                    <Suspense fallback={null}>
                        <DevBillingPanel />
                    </Suspense>
                )}
            </div>
        </div>
    );
}
