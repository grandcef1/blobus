// ARCHITECT: до первого хода серверного stage нет — стартовую сцену собираем из уже серверных plan и
// opening. Функция чистая: тот же вход даёт тот же кадр, из модельного текста ничего не выводится.
// ARCHITECT: серверный StageDto не несёт полей из opening — реплику-приветствие хук отдаёт отдельно как
// tutorLine, поэтому opening принимается для полноты серверного входа, но в кадр сцены не переносится.

import type { ChatLessonPlan, ChatOpening } from "@/api/chat";
import type { StageDto } from "./contract";

export interface InitialStageInput {
    readonly plan: ChatLessonPlan;
    readonly opening: ChatOpening;
    readonly messagesLeft: number | null;
}

export function buildInitialStage(input: InitialStageInput): StageDto {
    return {
        tutorEvent: "greeting",
        expects: "text",
        progress: {
            goal: input.plan.goal,
            rule: input.plan.rule,
            completion: 0,
            // ARCHITECT: пройденные слова считает сервер (plan.wordsDone): клиент их не выводит сам.
            wordsLearned: input.plan.wordsDone,
            messagesLeft: input.messagesLeft,
        },
        cards: [],
        annotation: null,
    };
}
