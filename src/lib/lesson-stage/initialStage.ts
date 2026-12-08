// ARCHITECT: до первого хода серверного stage нет — стартовую сцену собираем из уже серверных plan и
// opening. Функция чистая: тот же вход даёт тот же кадр, из модельного текста ничего не выводится.
// ARCHITECT: первое задание урока — открытая строка в реплике репетитора: карточек на старте нет, задача хода
// приходит от сервера строкой урока, а не картой (§ ТЗ-9).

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
