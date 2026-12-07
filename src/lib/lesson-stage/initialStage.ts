// ARCHITECT: до первого хода серверного stage нет — стартовую сцену собираем из уже серверных plan и
// opening. Функция чистая: тот же вход даёт тот же кадр, из модельного текста ничего не выводится.
// ARCHITECT: первое задание из opening становится картой задания (а не репликой репетитора): верный ответ
// сервер не раскрывает до попытки, поэтому карточка несёт только подпись задания.

import type { ChatLessonPlan, ChatOpening } from "@/api/chat";
import type { StageCard, StageDto } from "./contract";

export interface InitialStageInput {
    readonly plan: ChatLessonPlan;
    readonly opening: ChatOpening;
    readonly messagesLeft: number | null;
}

/** Карточка первого задания: пусто, если задания в opening нет. */
function taskCards(opening: ChatOpening): StageCard[] {
    const prompt = opening.task.trim();

    if (prompt === "") return [];

    return [{ kind: "quiz", id: "quiz", active: true, quizType: "gap-fill", prompt }];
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
        cards: taskCards(input.opening),
        annotation: null,
    };
}
