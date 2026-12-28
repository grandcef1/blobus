import type { Course } from "../server/learning/v2/public.ts";
import type { Action, View } from "../server/learning/v2/cafe-public.ts";

export function previewLesson(course?: Course): Promise<{
    initial: View;
    act(action: Action): Promise<View>;
    calls(): number;
}>;
