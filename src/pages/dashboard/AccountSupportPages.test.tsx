import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/utils";
import i18n, { ensureLanguage } from "@/lib/i18n";
import { DEFAULT_SETTINGS } from "@/api/settings";
import { OPERATOR_CONTACT_EMAIL } from "@/lib/legal";
import { PLANS } from "@/lib/plans";
import { BillingPage } from "./BillingPage";
import { HelpCenterPage } from "./HelpCenterPage";

const { settings, subscription, invoices, mutations, faq } = vi.hoisted(() => ({
    settings: vi.fn(),
    subscription: vi.fn(),
    invoices: vi.fn(),
    mutations: vi.fn(),
    faq: vi.fn(),
}));
vi.mock("@/lib/env", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/env")>()),
    USE_MOCKS: false,
}));
vi.mock("@/api/settings", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/api/settings")>()),
    fetchSettings: settings,
}));
vi.mock("@/hooks/queries/billing/useSubscription", () => ({ useSubscription: subscription }));
vi.mock("@/hooks/queries/billing/useInvoices", () => ({ useInvoices: invoices }));
vi.mock("@/hooks/queries/billing/useBillingMutations", () => ({ useBillingMutations: mutations }));
vi.mock("@/api/support", () => ({ fetchFaqItems: faq }));

beforeEach(async () => {
    vi.clearAllMocks();
    settings.mockReset();
    settings.mockResolvedValue(DEFAULT_SETTINGS);
    await i18n.changeLanguage("ru");
});

describe("production subscription", () => {
    it.each(["free", "pro"] as const)(
        "shows the actual %s plan without using unavailable billing endpoints",
        async (plan) => {
            settings.mockResolvedValue({ ...DEFAULT_SETTINGS, plan });
            renderWithProviders(<BillingPage />);
            const current = await screen.findByRole("region", { name: "Текущий тариф" });
            expect(
                within(current).getByRole("heading", {
                    name: plan === "free" ? "Blobus Free" : "Blobus Pro",
                })
            ).toBeVisible();
            const limits = within(current)
                .getAllByRole("definition")
                .map((node) => node.textContent);
            expect(limits).toEqual(
                [
                    PLANS[plan].lessonsLimit,
                    PLANS[plan].monthlyLessonsLimit,
                    PLANS[plan].messagesLimit,
                ].map(String)
            );
            expect(subscription).not.toHaveBeenCalled();
            expect(invoices).not.toHaveBeenCalled();
            expect(mutations).not.toHaveBeenCalled();
            expect(screen.getByRole("link", { name: "Написать в поддержку" })).toHaveAttribute(
                "href",
                `mailto:${OPERATOR_CONTACT_EMAIL}`
            );
            expect(screen.queryByRole("button")).not.toBeInTheDocument();
        }
    );

    it("shows loading and retries a failed settings read without guessing a plan", async () => {
        settings.mockRejectedValueOnce(new Error("unavailable"));
        renderWithProviders(<BillingPage />);
        expect(screen.getByRole("status")).toHaveTextContent("Загружаем текущий тариф");
        const retry = await screen.findByRole("button", { name: "Повторить" });
        expect(screen.queryByRole("heading", { name: "Blobus Free" })).not.toBeInTheDocument();
        fireEvent.click(retry);
        await screen.findByRole("heading", { name: "Blobus Free" });
        expect(settings).toHaveBeenCalledTimes(2);
    });
});

describe("production help", () => {
    it.each([
        ["ru", "Чем помочь?", "Написать письмо"],
        ["en", "How can we help?", "Write an email"],
        ["es", "¿En qué podemos ayudarte?", "Escribir un correo"],
    ] as const)(
        "has local %s guidance and a mail draft instead of mock tickets",
        async (language, title, action) => {
            await ensureLanguage(language);
            await i18n.changeLanguage(language);
            const { container } = renderWithProviders(<HelpCenterPage />);
            expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
            expect(screen.getByRole("link", { name: action })).toHaveAttribute(
                "href",
                `mailto:${OPERATOR_CONTACT_EMAIL}`
            );
            expect(container.querySelectorAll("details")).toHaveLength(6);
            expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
            expect(faq).not.toHaveBeenCalled();
            expect(settings).not.toHaveBeenCalled();
            expect(container.querySelector('a[href="/app/sessions"]')).toBeInTheDocument();
        }
    );

    it("updates its guidance when the interface language changes", async () => {
        renderWithProviders(<HelpCenterPage />);
        await ensureLanguage("es");
        await i18n.changeLanguage("es");
        await waitFor(() =>
            expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
                "¿En qué podemos ayudarte?"
            )
        );
    });
});
