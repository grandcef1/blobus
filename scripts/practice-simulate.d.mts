import type { Course } from "../server/learning/v2/public.ts";
import type { Action, View } from "../server/learning/v2/cafe-public.ts";

export function simulate(data: Record<string, unknown>): unknown;
export function previewLesson(
    course?: Course,
    length?: "drill" | "lesson"
): Promise<{
    initial: View;
    act(action: Action): Promise<View>;
    calls(): number;
}>;
export function fullLesson(course?: Course): ReturnType<typeof previewLesson>;
