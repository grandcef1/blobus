import { modeLabel } from "./useLesson";
import type { Course, Mode } from "../../server/learning/v2/public";

const courses: Record<Mode, Course> = {
    speaking: { mode: "speaking" },
    general: { mode: "general" },
    grammar: { mode: "grammar" },
    interview: {
        mode: "interview",
        format: "training",
        experience: "starter",
        difficulty: "standard",
    },
};
const choices: Record<Mode, string[]> = {
    speaking: ["Weekend plans", "Favourite music"],
    general: ["Moving a meeting", "Booking a hotel room"],
    grammar: ["Past Simple", "Present Continuous", "Present Simple"],
    interview: ["Customer support", "Junior developer"],
};
type Props = {
    fixedMode?: boolean;
    course: Course;
    busy: boolean;
    select: (c: Course) => void;
    start: (topic: string) => void;
};
export function PracticeSetup({ course, busy, select, start, fixedMode }: Props) {
    return (
        <fieldset className="practice-setup" disabled={busy} aria-label="Настройки занятия">
            {!fixedMode && (
                <div className="practice-switch" role="group" aria-label="Режим">
                    {Object.values(courses).map((c) => (
                        <button
                            type="button"
                            lang="en"
                            key={c.mode}
                            data-course={c.mode}
                            aria-pressed={course.mode === c.mode}
                            onClick={() => {
                                if (course.mode !== c.mode) select(c);
                            }}
                        >
                            {modeLabel(c.mode)}
                        </button>
                    ))}
                </div>
            )}
            {course.mode === "interview" && (
                <div className="practice-config">
                    <label>
                        Формат
                        <select
                            id="interview-format"
                            value={course.format}
                            onChange={(e) =>
                                select({
                                    ...course,
                                    format: e.target.value as typeof course.format,
                                })
                            }
                        >
                            <option value="training">Тренировка</option>
                            <option value="simulation">Симуляция</option>
                        </select>
                    </label>
                    <label>
                        Опыт
                        <select
                            id="interview-experience"
                            value={course.experience}
                            onChange={(e) =>
                                select({
                                    ...course,
                                    experience: e.target.value as typeof course.experience,
                                })
                            }
                        >
                            <option value="starter">Без опыта</option>
                            <option value="junior">Начинающий</option>
                            <option value="experienced">Специалист</option>
                            <option value="lead">Руководитель</option>
                        </select>
                    </label>
                    <label>
                        Вопросы
                        <select
                            id="interview-difficulty"
                            value={course.difficulty}
                            onChange={(e) =>
                                select({
                                    ...course,
                                    difficulty: e.target.value as typeof course.difficulty,
                                })
                            }
                        >
                            <option value="standard">Обычные</option>
                            <option value="challenging">Сложные</option>
                        </select>
                    </label>
                </div>
            )}
            {course.mode === "interview" && course.format === "simulation" && (
                <p>Без подсказок. Разбор появится в конце интервью.</p>
            )}
            <div className="practice-choices" role="group" aria-label="Быстрый старт">
                {choices[course.mode].map((topic) => (
                    <button type="button" lang="en" key={topic} onClick={() => start(topic)}>
                        {topic}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}
