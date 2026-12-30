// Production reads the assigned plan from settings. Payment controls and sample invoices
// remain in the development fixture branch until real billing endpoints exist.

import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, ArrowUpRight } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { fetchSettings } from "@/api/settings";
import { USE_MOCKS } from "@/lib/env";
import { OPERATOR_CONTACT_EMAIL } from "@/lib/legal";
import { PLANS } from "@/lib/plans";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import "./accountSupport.css";
import { useTranslation } from "react-i18next";
import { getPlanLimits } from "@/api/billing";
import { SectionFrame } from "@/components/shared/SectionFrame";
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
    return USE_MOCKS ? <MockBillingPage /> : <AccountBillingPage />;
}

function AccountBillingPage() {
    const { t, i18n } = useTranslation("billing");
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const query = useQuery({ queryKey: ["settings", userId], queryFn: fetchSettings });
    useAuthExpiry(query.error, query.isSuccess);
    if (query.isError)
        return (
            <SectionFrame>
                <ErrorState
                    title={t("errors.title")}
                    description={t("errors.description")}
                    retryLabel={t("errors.retry")}
                    onRetry={() => void query.refetch()}
                />
            </SectionFrame>
        );
    if (!query.data)
        return (
            <SectionFrame>
                <div className="account-support-page" role="status" aria-busy="true">
                    {t("account.loading")}
                </div>
            </SectionFrame>
        );

    const current = PLANS[query.data.plan];
    const price = (amount: number) =>
        new Intl.NumberFormat(i18n.resolvedLanguage ?? "ru", {
            style: "currency",
            currency: "USD",
        }).format(amount);
    const metrics = [
        { key: "dailyLessons", value: current.lessonsLimit },
        { key: "monthlyLessons", value: current.monthlyLessonsLimit },
        { key: "dailyMessages", value: current.messagesLimit },
    ] as const;
    return (
        <SectionFrame>
            <div className="account-support-page">
                <header className="account-support-heading">
                    <p className="account-support-eyebrow">{t("account.eyebrow")}</p>
                    <h1>{t("page.title")}</h1>
                    <p>{t("account.description")}</p>
                </header>
                <section className="account-plan" aria-labelledby="current-plan-title">
                    <div className="account-plan-name">
                        <p className="account-support-eyebrow" id="current-plan-title">
                            {t("current.title")}
                        </p>
                        <h2>{t(current.id === "free" ? "plans.free.name" : "plans.pro.name")}</h2>
                        <p>
                            {current.priceUsd === 0
                                ? t("current.free")
                                : t("account.catalogPrice", { price: price(current.priceUsd) })}
                        </p>
                    </div>
                    <dl className="account-plan-limits">
                        {metrics.map(({ key, value }) => (
                            <div key={key}>
                                <dt>{t(`account.${key}`)}</dt>
                                <dd>{value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
                <p className="account-support-note">{t("account.limitsNote")}</p>
                <section
                    className="account-plan-comparison"
                    aria-labelledby="plan-comparison-title"
                >
                    <h2 id="plan-comparison-title">{t("account.compare")}</h2>
                    <table>
                        <caption className="sr-only">{t("account.compare")}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t("account.limit")}</th>
                                {PLAN_ORDER.map((id) => (
                                    <th key={id} scope="col">
                                        {t(id === "free" ? "plans.free.name" : "plans.pro.name")}
                                        {id === current.id && (
                                            <span className="account-plan-current">
                                                {t("current.title")}
                                            </span>
                                        )}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <th scope="row">{t("account.dailyLessons")}</th>
                                {PLAN_ORDER.map((id) => (
                                    <td key={id}>{PLANS[id].lessonsLimit}</td>
                                ))}
                            </tr>
                            <tr>
                                <th scope="row">{t("account.monthlyLessons")}</th>
                                {PLAN_ORDER.map((id) => (
                                    <td key={id}>{PLANS[id].monthlyLessonsLimit}</td>
                                ))}
                            </tr>
                            <tr>
                                <th scope="row">{t("account.dailyMessages")}</th>
                                {PLAN_ORDER.map((id) => (
                                    <td key={id}>{PLANS[id].messagesLimit}</td>
                                ))}
                            </tr>
                            <tr>
                                <th scope="row">{t("account.monthlyPrice")}</th>
                                {PLAN_ORDER.map((id) => (
                                    <td key={id}>{price(PLANS[id].priceUsd)}</td>
                                ))}
                            </tr>
                        </tbody>
                    </table>
                </section>
                <section className="account-support-contact">
                    <div>
                        <h2>{t("account.contactTitle")}</h2>
                        <p>{t("account.unavailable")}</p>
                        <p className="account-support-note">{t("account.emailNote")}</p>
                    </div>
                    <a className="account-support-action" href={`mailto:${OPERATOR_CONTACT_EMAIL}`}>
                        <Mail size={18} aria-hidden="true" />
                        {t("account.contact")}
                        <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                </section>
            </div>
        </SectionFrame>
    );
}

function MockBillingPage() {
    const { t } = useTranslation("billing");
    const subscription = useSubscription();
    const invoices = useInvoices();
    const mutations = useBillingMutations();

    if (subscription.isError || invoices.isError) {
        return (
            <SectionFrame>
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
            </SectionFrame>
        );
    }

    if (!subscription.isSuccess || !invoices.isSuccess) return <BillingSkeleton />;

    const current = subscription.data;
    // ARCHITECT: одно ожидание на все действия: две одновременные операции над подпиской
    // конфликтовали бы друг с другом, поэтому кнопки блокируются целиком.
    const isPending = Object.values(mutations).some((mutation) => mutation.isPending);

    return (
        <SectionFrame>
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
        </SectionFrame>
    );
}
