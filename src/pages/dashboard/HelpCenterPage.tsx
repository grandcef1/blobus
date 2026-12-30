// Production guidance is local and translated. Sample tickets and automatic support
// replies belong only to the development fixture branch; the public /help is independent.

import { fetchFaqItems } from "@/api/support";
import { useMockQuery } from "@/hooks/useMockQuery";
import { HelpSkeleton } from "@/components/dashboard/skeletons/HelpSkeleton";
import { HelpCenter } from "@/components/help/HelpCenter";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight, Mail, Plus } from "lucide-react";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { USE_MOCKS } from "@/lib/env";
import { OPERATOR_CONTACT_EMAIL } from "@/lib/legal";
import "./accountSupport.css";

export function HelpCenterPage() {
    return USE_MOCKS ? <MockHelpCenterPage /> : <AccountHelpCenterPage />;
}

const questions = ["start", "history", "settings", "limits", "account", "error"] as const;

function AccountHelpCenterPage() {
    const { t } = useTranslation("help");
    const links = [
        { to: "/app/sessions", label: t("links.sessions") },
        { to: "/app/settings", label: t("links.settings") },
        { to: "/app/billing", label: t("links.billing") },
    ];
    return (
        <SectionFrame>
            <div className="account-support-page">
                <header className="account-support-heading">
                    <p className="account-support-eyebrow">{t("eyebrow")}</p>
                    <h1>{t("title")}</h1>
                    <p>{t("description")}</p>
                </header>
                <nav className="account-help-shortcuts" aria-label={t("links.label")}>
                    {links.map((link) => (
                        <Link key={link.to} to={link.to}>
                            {link.label}
                            <ArrowUpRight size={18} aria-hidden="true" />
                        </Link>
                    ))}
                </nav>
                <div className="account-help-layout">
                    <section className="account-help-faq" aria-labelledby="help-faq-title">
                        <h2 id="help-faq-title">{t("faqTitle")}</h2>
                        {questions.map((id) => (
                            <details key={id}>
                                <summary>
                                    {t(`faq.${id}.question`)}
                                    <Plus size={18} aria-hidden="true" />
                                </summary>
                                <p>{t(`faq.${id}.answer`)}</p>
                            </details>
                        ))}
                    </section>
                    <aside className="account-help-contact" aria-labelledby="help-contact-title">
                        <Mail
                            className="account-help-contact-icon"
                            size={28}
                            strokeWidth={1.4}
                            aria-hidden="true"
                        />
                        <h2 id="help-contact-title">{t("contactTitle")}</h2>
                        <p>{t("contactDescription")}</p>
                        <a
                            className="account-support-action"
                            href={`mailto:${OPERATOR_CONTACT_EMAIL}`}
                        >
                            {t("contactAction")}
                            <ArrowUpRight size={16} aria-hidden="true" />
                        </a>
                        <p className="account-support-email">{OPERATOR_CONTACT_EMAIL}</p>
                        <p className="account-support-note">{t("emailNote")}</p>
                        <div className="account-help-message-hint">
                            <h3>{t("messageTitle")}</h3>
                            <p>{t("messageHint")}</p>
                        </div>
                    </aside>
                </div>
            </div>
        </SectionFrame>
    );
}

function MockHelpCenterPage() {
    const { data: faqItems, isLoading } = useMockQuery(fetchFaqItems);

    return (
        <div className="min-h-[calc(100dvh-4rem)] p-4 md:p-6">
            <div className="mx-auto max-w-6xl">
                {isLoading || faqItems === null ? (
                    <HelpSkeleton />
                ) : (
                    <HelpCenter faqItems={faqItems} />
                )}
            </div>
        </div>
    );
}
