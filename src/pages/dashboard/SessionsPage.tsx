import { useDeferredValue, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, MessagesSquare, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { fetchEarlierSessions, SESSION_PAGE_SIZE, type SessionSummaryDto } from "@/api/sessions";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { useSessions } from "@/hooks/useSessions";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { createSessionActions } from "@/hooks/useSessionActions";
import { getSessionTitle } from "@/lib/sessionTitle";
import { useAuthStore } from "@/store/auth";
import { SessionCard } from "./SessionCard";
import { SessionSummaryCard } from "./SessionSummaryCard";
import "./sessions.css";

function nextCursor(page: SessionSummaryDto[]) {
    const last = page[page.length - 1];
    return page.length === SESSION_PAGE_SIZE && last
        ? { createdAt: last.createdAt, id: last.id }
        : null;
}

export function SessionsPage() {
    const { t, i18n } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { t: tChat } = useTranslation("chat");
    const { kind, sessions, isLoading, isError, refetch } = useSessions();
    const queryClient = useQueryClient();
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const [search, setSearch] = useState("");
    const [expanded, setExpanded] = useState(false);
    const filter = useDeferredValue(search.trim().toLocaleLowerCase(i18n.language));

    // Share the first page with the sidebar. Additional pages only load here,
    // under the same owner and mutation invalidation prefix.
    const cursor = kind === "real" ? nextCursor(sessions) : null;
    const history = useInfiniteQuery({
        queryKey: ["sessions", userId, "earlier", cursor],
        initialPageParam: cursor,
        queryFn: ({ pageParam }) =>
            pageParam ? fetchEarlierSessions(pageParam) : Promise.resolve([]),
        getNextPageParam: nextCursor,
        enabled: kind === "real" && userId !== null && expanded && !!cursor,
        retry: false,
    });
    useAuthExpiry(history.error, history.isSuccess);
    const earlier = expanded ? (history.data?.pages.flat() ?? []) : [];
    const canLoad = cursor && (!expanded || history.hasNextPage);
    const searchable = sessions.length > 6 || search !== "";
    const matches = (summary: SessionSummaryDto) =>
        !filter ||
        [summary.title, getSessionTitle({ ...summary, title: null }, t, i18n.language)]
            .join(" ")
            .toLocaleLowerCase(i18n.language)
            .includes(filter);

    const cards =
        kind === "mock"
            ? sessions
                  .filter((s) =>
                      matches({
                          id: s.id,
                          title: s.title,
                          mode: s.learningMode,
                          tutorId: s.repetitorId,
                          createdAt: new Date(s.createdAt).toISOString(),
                          updatedAt: new Date(s.lastActivityAt).toISOString(),
                      })
                  )
                  .map((session) => <SessionCard key={session.id} session={session} />)
            : [...sessions, ...earlier].filter(matches).map((summary) => (
                  <SessionSummaryCard
                      key={summary.id}
                      summary={summary}
                      actions={createSessionActions({
                          sessionId: summary.id,
                          queryClient,
                          userId,
                          t: tChat,
                          tCommon,
                      })}
                  />
              ));
    const error = (retry: () => void) => (
        <ErrorState
            className="history-state"
            title={tCommon("states.error.title")}
            description={tCommon("states.error.description")}
            retryLabel={tCommon("states.error.reload")}
            onRetry={retry}
        />
    );

    return (
        <SectionFrame>
            <div className="session-history">
                {isLoading ? (
                    <div className="history-loading" aria-busy="true">
                        {[0, 1, 2, 3].map((id) => (
                            <div key={id} />
                        ))}
                    </div>
                ) : (
                    <>
                        <header>
                            <h1>{t("sessions.title")}</h1>
                            <p>{t("sessions.subtitle")}</p>
                        </header>
                        {isError ? (
                            error(() => void refetch())
                        ) : !sessions.length ? (
                            <EmptyState
                                className="history-state"
                                icon={MessagesSquare}
                                title={tCommon("states.empty.sessions.title")}
                                description={tCommon("states.empty.sessions.description")}
                                action={
                                    (kind === "mock" || userId) && (
                                        <Link to="/session/new" className="history-start">
                                            {tCommon("states.empty.sessions.action")}
                                        </Link>
                                    )
                                }
                            />
                        ) : (
                            <>
                                {searchable && (
                                    <div className="history-search">
                                        <Search size={18} aria-hidden="true" />
                                        <input
                                            type="search"
                                            value={search}
                                            onChange={(event) =>
                                                setSearch(event.currentTarget.value)
                                            }
                                            placeholder={t("sessions.search")}
                                            aria-label={t("sessions.search")}
                                        />
                                        {search && (
                                            <button
                                                type="button"
                                                aria-label={t("sessions.clear")}
                                                onClick={() => setSearch("")}
                                            >
                                                <X size={18} aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>
                                )}
                                {cards.length > 0 ? (
                                    <ul>
                                        {cards.map((card) => (
                                            <li key={card.key}>{card}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="history-none" role="status">
                                        {t("sessions.noResults")}
                                    </p>
                                )}
                                {history.isError && expanded
                                    ? error(() => {
                                          if (history.isFetchNextPageError)
                                              void history.fetchNextPage();
                                          else void history.refetch();
                                      })
                                    : (canLoad || history.isFetching) && (
                                          <button
                                              type="button"
                                              className="history-more"
                                              onClick={() => {
                                                  if (!expanded) setExpanded(true);
                                                  else void history.fetchNextPage();
                                              }}
                                              disabled={history.isFetching}
                                              aria-busy={history.isFetching}
                                          >
                                              {t("sessions.loadMore")}
                                              <ChevronDown size={18} aria-hidden="true" />
                                          </button>
                                      )}
                            </>
                        )}
                    </>
                )}
            </div>
        </SectionFrame>
    );
}
