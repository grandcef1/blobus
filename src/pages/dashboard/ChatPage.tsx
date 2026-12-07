// ARCHITECT: страница чата — только выбор ветки данных: и мок-, и real-ветка рисуют одну сцену урока
// (RealChatView), поэтому разметка одна, а различается лишь источник (мок-фикстуры против SSE).

import { RealChatView } from "@/components/chat/RealChatView";

export function ChatPage() {
    return <RealChatView />;
}
