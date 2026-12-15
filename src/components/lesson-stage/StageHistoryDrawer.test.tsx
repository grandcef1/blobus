import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { ChatFeedMessage } from "@/hooks/useChat";
import { StageHistoryDrawer } from "./StageHistoryDrawer";

vi.mock("@/hooks/useSessions", () => ({ useSessions: () => ({ kind: "real", sessions: [] }) }));
vi.mock("@/hooks/useProfile", () => ({ useProfile: () => ({ profile: null }) }));
vi.mock("@/components/shared/BlobatarAvatar", () => ({
    BlobatarAvatar: ({ id }: { id: string }) => <span data-testid="author-avatar">{id}</span>,
}));

function message(id: string, tutorId?: string): ChatFeedMessage {
    return {
        id,
        role: "assistant",
        serverId: null,
        quizState: null,
        live: false,
        tutorId,
        content: id,
        cards: null,
        voiceId: null,
        task: null,
        taskTranslation: null,
        createdAt: 1,
        words: [],
    };
}

describe("StageHistoryDrawer", () => {
    it("сохраняет разных авторов и не подставляет персонажа старым сообщениям", () => {
        render(
            <MemoryRouter>
                <StageHistoryDrawer
                    open
                    onOpenChange={vi.fn()}
                    currentSessionId="session"
                    triggerRef={{ current: null }}
                    messages={[
                        message("first", "miya"),
                        message("second", "nova"),
                        message("old"),
                        message("unknown", "missing"),
                    ]}
                />
            </MemoryRouter>
        );
        const rows = screen.getAllByTestId("stage-history-message");
        expect(within(rows[0]!).queryByTestId("author-avatar")).toBeNull();
        expect(within(rows[1]!).queryByTestId("author-avatar")).toBeNull();
        expect(within(rows[2]!).getByTestId("author-avatar")).toHaveTextContent("nova");
        expect(within(rows[3]!).getByTestId("author-avatar")).toHaveTextContent("miya");
    });
});
