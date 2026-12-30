import { useRef } from "react";
import { ArrowUpRight, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import type { Course, Mode } from "../../server/learning/v2/public";
import type { Labels } from "./copy";

const choices: Record<Mode, string[]> = {
    speaking: ["Weekend plans", "Favourite music"],
    general: ["Moving a meeting", "Booking a hotel room"],
    grammar: ["Past Simple", "Present Continuous", "Present Simple"],
    interview: ["Customer support", "Junior developer"],
};

const options = {
    format: ["training", "simulation"],
    experience: ["starter", "junior", "experienced", "lead"],
    difficulty: ["standard", "challenging"],
} as const;

interface Props {
    course: Course;
    busy: boolean;
    t: Labels;
    select: (c: Course) => void;
    start: (topic: string) => void;
}

export function PracticeSetup({ course, busy, t, select, start }: Props) {
    const settings = useRef<HTMLDialogElement>(null);
    const interview = course.mode === "interview" ? course : null;
    return (
        <div className="practice-setup">
            {interview && (
                <p className="station-subtitle">
                    {t.roleHint} {interview.format === "simulation" && t.simulationHint}
                </p>
            )}
            <div className="practice-choices" role="group" aria-label={t.examples}>
                {choices[course.mode].map((topic) => (
                    <button
                        type="button"
                        lang="en"
                        key={topic}
                        disabled={busy}
                        onClick={(event) => {
                            if (event.detail < 2) start(topic);
                        }}
                    >
                        {topic}
                        <ArrowUpRight aria-hidden size={15} />
                    </button>
                ))}
            </div>
            {interview && (
                <>
                    <button
                        className="practice-config"
                        type="button"
                        aria-haspopup="dialog"
                        title={t.settings}
                        disabled={busy}
                        onClick={() => settings.current?.showModal()}
                    >
                        <SlidersHorizontal aria-hidden size={15} />
                        <span>
                            {[
                                t[interview.format],
                                t[interview.experience],
                                t[interview.difficulty],
                            ].join(" · ")}
                        </span>
                        <ChevronDown aria-hidden size={15} />
                    </button>
                    <dialog
                        className="lesson-dialog"
                        ref={settings}
                        aria-labelledby="interview-settings"
                    >
                        <div className="lesson-dialog-top">
                            <h2 id="interview-settings">{t.settings}</h2>
                            <button
                                className="station-icon"
                                type="button"
                                aria-label={t.close}
                                onClick={() => settings.current?.close()}
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="practice-fields">
                            {(["format", "experience", "difficulty"] as const).map((field) => (
                                <label key={field}>
                                    {t[field]}
                                    <select
                                        id={"interview-" + field}
                                        value={interview[field]}
                                        onChange={(event) =>
                                            select({
                                                ...interview,
                                                [field]: event.currentTarget.value,
                                            })
                                        }
                                        disabled={busy}
                                    >
                                        {options[field].map((value) => (
                                            <option key={value} value={value}>
                                                {t[value]}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            ))}
                        </div>
                        {interview.format === "simulation" && <p>{t.simulationHint}</p>}
                        <button
                            className="station-primary"
                            type="button"
                            onClick={() => settings.current?.close()}
                        >
                            {t.ready}
                        </button>
                    </dialog>
                </>
            )}
        </div>
    );
}
