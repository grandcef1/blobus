import { lazy, Suspense } from "react";
import { useParams } from "react-router-dom";
import { Cafe } from "@/cafe/Cafe";
import { USE_MOCKS } from "@/lib/env";

// Mock fixtures exercise the legacy stage in the local component gallery.
// No URL or query string can activate that transport on production.
const Fixtures = USE_MOCKS
    ? lazy(async () => ({ default: (await import("@/components/chat/RealChatView")).RealChatView }))
    : null;

export function ChatPage() {
    const { sessionId = "" } = useParams();
    if (Fixtures)
        return (
            <Suspense fallback={null}>
                <Fixtures />
            </Suspense>
        );
    return <Cafe key={sessionId} sessionId={sessionId} />;
}
