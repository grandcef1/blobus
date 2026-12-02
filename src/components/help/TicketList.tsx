// ARCHITECT: список обращений. Строка — кнопка, а не div: переход в тред обязан работать с
// клавиатуры. Тема усечена, время относительное — абсолютная дата в списке читается хуже.

import { useTranslation } from "react-i18next";
import { LifeBuoy } from "lucide-react";
import { formatRelativeTime } from "@/lib/relativeTime";
import { FOCUS_RING } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { CHROME_GLASS, CHROME_PANEL_RADIUS } from "@/components/shared/chromeSurface";
import { EmptyState } from "@/components/shared/EmptyState";
import { TicketStatusBadge } from "./TicketStatusBadge";
import type { SupportTicket } from "@/types/support";

interface TicketListProps {
    tickets: SupportTicket[];
    onSelect: (ticketId: string) => void;
}

export function TicketList({ tickets, onSelect }: TicketListProps) {
    const { t } = useTranslation();

    return (
        <section
            aria-labelledby="help-tickets-title"
            className={cn("p-4 md:p-5", CHROME_GLASS, CHROME_PANEL_RADIUS)}
        >
            <h2 id="help-tickets-title" className="text-base font-medium text-[#f0f0f5]">
                {t("help.tickets.title")}
            </h2>

            {tickets.length === 0 ? (
                /* ARCHITECT: пустое состояние внутри карточки: поверхность и отступы берём у самой
                   карточки, иначе получилась бы коробка в коробке. */
                <EmptyState
                    className="mt-4 bg-transparent p-0"
                    icon={LifeBuoy}
                    title={t("states.empty.tickets.title")}
                    description={t("states.empty.tickets.description")}
                />
            ) : (
                <ul className="mt-3 flex flex-col gap-1">
                    {tickets.map((ticket) => (
                        <li key={ticket.id}>
                            <button
                                type="button"
                                onClick={() => onSelect(ticket.id)}
                                className={cn(
                                    "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-white/[0.04]",
                                    FOCUS_RING
                                )}
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-[#f0f0f5]/80">
                                        {ticket.subject}
                                    </span>
                                    <span className="mt-0.5 block text-xs text-[#f0f0f5]/40">
                                        {formatRelativeTime(ticket.updatedAt)}
                                    </span>
                                </span>
                                <TicketStatusBadge status={ticket.status} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
