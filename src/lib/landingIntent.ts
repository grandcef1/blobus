import { primaryTutorIds, type PrimaryTutorId } from "../../server/activeTutors";
import { MOCK_LEARNING_MODES } from "@/api/mocks/repetitors";
import type { LearningMode, OnboardingData } from "@/types/onboarding";

export interface LessonChoice {
    tutor?: PrimaryTutorId;
    mode?: LearningMode;
}

export function lessonLink(path: "/onboarding" | "/session/new", choice: LessonChoice): string {
    const params = new URLSearchParams({ from: "landing" });
    if (choice.tutor) params.set("tutor", choice.tutor);
    if (choice.mode) params.set("mode", choice.mode);
    return path + "?" + params;
}

export function landingChoice(params: URLSearchParams): LessonChoice {
    if (params.get("from") !== "landing") return {};
    return {
        tutor: primaryTutorIds.find((id) => id === params.get("tutor")),
        mode: MOCK_LEARNING_MODES.find(({ id }) => id === params.get("mode"))?.id,
    };
}

// A landing link supplies defaults only. A draft belongs to its owner and always wins.
export function withLessonChoice(data: OnboardingData, choice: LessonChoice): OnboardingData {
    return {
        ...data,
        blobatarId: data.blobatarId ?? choice.tutor ?? null,
        learningMode: data.learningMode ?? choice.mode ?? null,
    };
}
