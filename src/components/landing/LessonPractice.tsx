import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { StartLesson } from "./StartLesson";

const topics = [
    { id: "tense", prefix: "We ", error: "go", fix: "went", suffix: " to the cinema last night." },
    { id: "form", prefix: "She ", error: "watch", fix: "watches", suffix: " a film every Friday." },
    {
        id: "order",
        prefix: "Where ",
        error: "you did",
        fix: "did you",
        suffix: " buy the tickets?",
    },
] as const;
const paths = [
    "M0 108 H32 C90 108 70 28 130 28 H174",
    "M0 108 H174",
    "M0 108 H32 C90 108 70 188 130 188 H174",
];

export function LessonPractice() {
    const { t } = useTranslation("landing");
    const [selected, select] = useState(0);
    const reduced = useReducedMotion();
    const example = topics[selected];
    return (
        <section
            id="practice"
            className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8"
            aria-labelledby="practice-title"
        >
            <div className="border-y border-white/10 py-12 md:py-16">
                <h2 id="practice-title" className="text-4xl font-bold tracking-tight md:text-5xl">
                    {t("practice.title")}
                </h2>
                <p className="mt-4 max-w-xl leading-relaxed text-white/60 md:text-lg">
                    {t("practice.subtitle")}
                </p>
                <div className="mt-8 grid items-center gap-y-6 lg:grid-cols-12">
                    <div className="lg:col-span-5" aria-live="polite">
                        <p className="text-sm text-white/55">{t("practice.sentence")}</p>
                        <motion.p
                            key={example.id}
                            initial={reduced ? false : { opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.22 }}
                            className="mt-4 min-h-28 text-balance text-3xl font-medium leading-tight tracking-tight md:text-4xl"
                            lang="en"
                        >
                            {example.prefix}
                            <del aria-hidden="true" className="whitespace-nowrap text-white/45">
                                {example.error}
                            </del>{" "}
                            <span className="whitespace-nowrap text-emerald-300">
                                {example.fix}
                            </span>
                            {example.suffix}
                        </motion.p>
                    </div>
                    <svg
                        viewBox="0 0 180 216"
                        preserveAspectRatio="none"
                        fill="none"
                        className="hidden h-54 w-full lg:col-span-2 lg:block"
                        aria-hidden="true"
                    >
                        {paths.map((path, i) => (
                            <g key={path}>
                                <path d={path} stroke="white" opacity=".22" strokeDasharray="2 4" />
                                {i === selected && (
                                    <motion.path
                                        d={path}
                                        stroke="currentColor"
                                        strokeWidth="1.25"
                                        initial={reduced ? false : { pathLength: 0 }}
                                        whileInView={{ pathLength: 1 }}
                                        viewport={{ once: true }}
                                        transition={{ duration: 0.48, ease: "easeInOut" }}
                                    />
                                )}
                                <circle
                                    cx="174"
                                    cy={28 + i * 80}
                                    r="3"
                                    fill="currentColor"
                                    opacity={i === selected ? 1 : 0.3}
                                />
                            </g>
                        ))}
                    </svg>
                    <div className="grid gap-2 lg:col-span-5 lg:pl-5">
                        {topics.map(({ id }, i) => (
                            <button
                                key={id}
                                type="button"
                                aria-pressed={i === selected}
                                onClick={() => select(i)}
                                className={cn(
                                    "flex min-h-16 flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2 text-left transition-colors hover:border-white/30 focus-visible:ring-2 active:bg-white/10 md:min-h-18",
                                    i === selected
                                        ? "border-white/25 bg-white/5"
                                        : "border-white/10 text-white/60"
                                )}
                            >
                                <span className="text-sm">{t(`practice.labels.${id}`)}</span>
                                <span className="font-medium">{t(`practice.tasks.${id}`)}</span>
                            </button>
                        ))}
                    </div>
                </div>
                <div className="mt-8 flex flex-wrap items-center justify-between gap-5">
                    <p
                        aria-live="polite"
                        className="min-h-12 max-w-xl text-pretty leading-relaxed text-white/70"
                    >
                        {t(`practice.notes.${example.id}`)}
                    </p>
                    <StartLesson />
                </div>
            </div>
        </section>
    );
}
