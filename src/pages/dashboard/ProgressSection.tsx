import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ProgressDayDto } from "@/api/progress";

type Period = 7 | 30;
interface Props {
    days?: readonly ProgressDayDto[];
    onRetry: () => void;
}

export function ProgressSection({ days, onRetry }: Props) {
    const { t } = useTranslation("dashboard");
    const [period, setPeriod] = useState<Period>(7);
    return (
        <section className="study-activity" aria-labelledby="study-chart-title">
            <header>
                <h2 id="study-chart-title">
                    {period === 7 ? t("overview.activity.title") : t("overview.activity.month")}
                </h2>
                {days && (
                    <div
                        className="study-period"
                        role="group"
                        aria-label={t("overview.activity.period")}
                    >
                        {([7, 30] as const).map((value) => (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={period === value}
                                onClick={() => setPeriod(value)}
                            >
                                {value === 7
                                    ? t("overview.activity.weekButton")
                                    : t("overview.activity.monthButton")}
                            </button>
                        ))}
                    </div>
                )}
            </header>
            {days ? (
                <DayChart key={period} data={days.slice(-period)} />
            ) : (
                <div className="study-unavailable">
                    <p>{t("overview.activity.unavailable")}</p>
                    <button type="button" onClick={onRetry}>
                        {t("overview.activity.retry")}
                    </button>
                </div>
            )}
        </section>
    );
}

function DayChart({ data }: { data: readonly ProgressDayDto[] }) {
    const { t, i18n } = useTranslation("dashboard");
    const [index, setIndex] = useState(data.length - 1);
    const maximum = Math.max(1, ...data.map((day) => day.messages));
    const total = data.reduce((sum, day) => sum + day.messages, 0);
    const active = data.filter((day) => day.messages > 0).length;
    const dateFormat = new Intl.DateTimeFormat(i18n.language, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
    });
    const tickFormat = new Intl.DateTimeFormat(i18n.language, {
        day: "numeric",
        month: "numeric",
        timeZone: "UTC",
    });
    const selected = data[index];
    const value = t("overview.activity.day", {
        date: dateFormat.format(new Date(selected.date)),
        messages: selected.messages,
    });

    function select(value: number) {
        setIndex(Math.max(0, Math.min(data.length - 1, value)));
    }
    function point(event: MouseEvent<HTMLDivElement>) {
        // Measure the columns, excluding the gutter on either side of the chart.
        const first = event.currentTarget.firstElementChild?.getBoundingClientRect();
        if (first && first.width > 0)
            select(Math.floor((event.clientX - first.left) / first.width));
    }
    function move(event: KeyboardEvent<HTMLDivElement>) {
        const targets: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            Home: 0,
            End: data.length - 1,
            PageUp: index + 7,
            PageDown: index - 7,
        };
        if (typeof targets[event.key] !== "number") return;
        event.preventDefault();
        select(targets[event.key]);
    }

    return (
        <>
            <div className="study-caption">
                <p aria-live="polite">
                    {total
                        ? t("overview.activity.summary", { messages: total, days: active })
                        : t("overview.activity.empty")}
                </p>
                <strong>{value}</strong>
            </div>
            <div
                className="study-chart"
                role="slider"
                tabIndex={0}
                aria-label={t("overview.activity.inspect")}
                aria-valuemin={1}
                aria-valuemax={data.length}
                aria-valuenow={index + 1}
                aria-valuetext={value}
                onKeyDown={move}
                onPointerMove={point}
                onClick={point}
            >
                {data.map((day, i) => (
                    <div key={day.date} aria-hidden="true" data-current={i === index}>
                        <div className="study-bar">
                            {day.messages > 0 && (
                                <span style={{ height: `${(100 * day.messages) / maximum}%` }} />
                            )}
                        </div>
                        <span className="study-tick">
                            {(data.length === 7 || [0, 7, 14, 21, 29].includes(i)) &&
                                tickFormat.format(new Date(day.date))}
                        </span>
                    </div>
                ))}
            </div>
            <p className="study-definition">{t("overview.activity.definition")}</p>
        </>
    );
}
