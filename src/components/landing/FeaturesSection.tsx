import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import {
    motion,
    useAnimationFrame,
    useMotionValue,
    useReducedMotion,
    useInView,
} from "framer-motion";
import type { MotionValue, Variants } from "framer-motion";
import { useTranslation } from "react-i18next";
import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { LessonStagePreview } from "./LessonStagePreview";
import { MiniBlobatar } from "@/components/landing/MiniBlobatar";

// ARCHITECT: заголовки карточек — ключи словаря landing: текст живёт в src/locales, здесь остаётся
// только раскладка (span) и тайминг появления.
const FEATURES = [
    {
        id: "personalization",
        titleKey: "features.cards.personalization.title",
        descriptionKey: "features.cards.personalization.description",
        span: "md:col-span-2",
        delay: 0.1,
    },
    {
        id: "assessment",
        titleKey: "features.cards.assessment.title",
        descriptionKey: "features.cards.assessment.description",
        span: "md:col-span-1",
        delay: 0.2,
    },
    {
        id: "modes",
        titleKey: "features.cards.modes.title",
        descriptionKey: "features.cards.modes.description",
        span: "md:col-span-1",
        delay: 0.3,
    },
] as const;

type FeatureId = (typeof FEATURES)[number]["id"];

interface FeatureCardProps {
    title: string;
    children: ReactNode;
    description?: string;
    className?: string;
    delay: number;
}

const containerVariants: Variants = {
    hidden: {},
    visible: {
        transition: { staggerChildren: 0.1 },
    },
};

const cardVariants: Variants = {
    hidden: { opacity: 0, y: 24 },
    visible: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.5, ease: "easeOut" },
    },
};

function FeatureCard({ title, children, description, className, delay }: FeatureCardProps) {
    return (
        <motion.div
            variants={cardVariants}
            transition={{ delay }}
            className={`group h-full rounded-3xl ${className ?? ""}`}
        >
            <motion.div className="h-full rounded-3xl border border-white/5 bg-white/[0.02] transition-colors duration-300 group-hover:border-white/15 group-hover:bg-white/[0.04]">
                <div className="flex h-full flex-col p-6 md:p-8">
                    <h3 className="text-lg font-semibold text-[#f0f0f5] mb-4 md:text-xl">
                        {title}
                    </h3>
                    <div className="flex-1">{children}</div>
                    {description && (
                        <p className="mt-6 text-sm leading-relaxed text-[#f0f0f5]/60">
                            {description}
                        </p>
                    )}
                </div>
            </motion.div>
        </motion.div>
    );
}

const MARQUEE_SPEED_PX_PER_SEC = 50;

function usePingPongX(
    viewportRef: RefObject<HTMLDivElement | null>,
    trackRef: RefObject<HTMLDivElement | null>,
    speedPxPerSec: number
): MotionValue<number> {
    const xMotion = useMotionValue(0);
    const reduced = useReducedMotion();
    const visible = useInView(viewportRef);
    const [distance, setDistance] = useState(0);

    useEffect(() => {
        const viewport = viewportRef.current;
        const track = trackRef.current;
        if (!viewport || !track) return;

        const measure = (): void => {
            const next = Math.max(0, track.scrollWidth - viewport.clientWidth);
            setDistance(next);
        };

        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(viewport);
        observer.observe(track);
        return () => observer.disconnect();
    }, [viewportRef, trackRef]);

    useAnimationFrame((t) => {
        if (!visible) return;
        if (reduced || distance <= 0) {
            xMotion.set(0);
            return;
        }
        const periodMs = ((2 * distance) / speedPxPerSec) * 1000;
        const phase = (t % periodMs) / periodMs;
        const triangle = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
        xMotion.set(-distance * triangle);
    });

    return xMotion;
}

function BlobatarMarquee() {
    const viewportRef = useRef<HTMLDivElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const xMotion = usePingPongX(viewportRef, trackRef, MARQUEE_SPEED_PX_PER_SEC);

    return (
        <div
            ref={viewportRef}
            className="relative w-full overflow-hidden py-2 motion-reduce:overflow-x-auto motion-reduce:[&_[aria-hidden=true]]:hidden"
        >
            <motion.div ref={trackRef} className="flex w-max shrink-0 gap-8" style={{ x: xMotion }}>
                {/* ARCHITECT: лента строится из общего мока персонажей: порядок и подписи
                    совпадают с шагом выбора, второй набор traits удалён. */}
                {[0, 1].map((copy) =>
                    MOCK_BLOBATARS.map((blobatar, index) => (
                        <div
                            key={`${blobatar.id}-${copy}-${index}`}
                            className="flex w-24 shrink-0 flex-col items-center gap-3"
                            aria-hidden={copy > 0 ? true : undefined}
                        >
                            <MiniBlobatar name={blobatar.name} traits={blobatar.traits} />
                            <span className="whitespace-nowrap text-xs font-medium text-[#f0f0f5]/60">
                                {blobatar.name}
                            </span>
                        </div>
                    ))
                )}
            </motion.div>
        </div>
    );
}

// ARCHITECT: подписи шагов берутся из общих ключей common.steps — того же набора, на который
// перейдёт мастер: лендинг и продукт не могут разойтись по названиям. Длительности — ключи landing.
const STEPS = [
    { labelKey: "steps.intro", durationKey: "features.assessment.durations.intro" },
    { labelKey: "steps.assessment", durationKey: "features.assessment.durations.assessment" },
    { labelKey: "steps.goals", durationKey: "features.assessment.durations.goals" },
    { labelKey: "steps.schedule", durationKey: "features.assessment.durations.schedule" },
    { labelKey: "steps.lesson", durationKey: "features.assessment.durations.lesson" },
] as const;

const NODE_DELAY_BASE = 0.2;
const STEP_INTERVAL = 0.5;

interface StepNodeProps {
    index: number;
}

function StepNode({ index }: StepNodeProps) {
    const delay = NODE_DELAY_BASE + index * STEP_INTERVAL;

    return (
        <motion.div
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
            initial={{
                backgroundColor: "rgba(255,255,255,0.08)",
                borderColor: "rgba(255,255,255,0.2)",
            }}
            whileInView={{ backgroundColor: "#f0f0f5", borderColor: "#f0f0f5" }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.3, delay }}
        >
            <motion.span
                initial={{ scale: 0 }}
                whileInView={{ scale: 1 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ delay: delay + 0.2, duration: 0.25, ease: "easeOut" }}
                className="text-[9px] font-bold text-black"
                aria-hidden="true"
            >
                ✓
            </motion.span>
        </motion.div>
    );
}

interface StepSegmentProps {
    index: number;
}

function StepSegment({ index }: StepSegmentProps) {
    return (
        <div
            className="relative my-1.5 min-h-4 w-0.5 flex-1 overflow-hidden rounded-full bg-white/10"
            aria-hidden="true"
        >
            <motion.div
                className="absolute inset-0 origin-top bg-gradient-to-b from-[#f0f0f5]/40 to-[#f0f0f5]"
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{
                    duration: 0.35,
                    delay: NODE_DELAY_BASE + index * STEP_INTERVAL + 0.25,
                    ease: "easeInOut",
                }}
            />
        </div>
    );
}

interface StepRowProps {
    label: string;
    duration: string;
}

function StepRow({ label, duration }: StepRowProps) {
    return (
        <div className="flex h-5 flex-1 items-center self-start">
            <span className="text-sm leading-5 text-[#f0f0f5]/70">{label}</span>
            <span
                className="mx-3 flex-1 border-b border-dotted border-white/10"
                aria-hidden="true"
            />
            <span className="text-xs tabular-nums whitespace-nowrap text-[#f0f0f5]/40">
                {duration}
            </span>
        </div>
    );
}

function ProgressSteps() {
    const { t } = useTranslation("landing");
    const { t: tCommon } = useTranslation("common");

    return (
        <div className="flex h-full flex-col">
            <ol aria-label={t("features.assessment.stepsLabel")} className="flex flex-1 flex-col">
                {STEPS.map((step, index) => {
                    const isLast = index === STEPS.length - 1;
                    return (
                        <li
                            key={step.labelKey}
                            className={`flex gap-3.5 ${isLast ? "" : "flex-1"}`}
                        >
                            <div className="flex flex-col items-center">
                                <StepNode index={index} />
                                {!isLast && <StepSegment index={index} />}
                            </div>
                            <StepRow
                                label={tCommon(step.labelKey)}
                                duration={t(step.durationKey)}
                            />
                        </li>
                    );
                })}
            </ol>
            <p className="mt-6 text-sm text-[#f0f0f5]/60">{t("features.assessment.note")}</p>
        </div>
    );
}

const MODES = [
    {
        id: "interview",
        labelKey: "features.modes.interview.label",
        hintKey: "features.modes.interview.hint",
        badgeKey: "features.modes.interview.badge",
    },
    {
        id: "speaking",
        labelKey: "features.modes.speaking.label",
        hintKey: "features.modes.speaking.hint",
        badgeKey: null,
    },
    {
        id: "grammar",
        labelKey: "features.modes.grammar.label",
        hintKey: "features.modes.grammar.hint",
        badgeKey: null,
    },
    {
        id: "general",
        labelKey: "features.modes.general.label",
        hintKey: "features.modes.general.hint",
        badgeKey: null,
    },
] as const;

type Mode = (typeof MODES)[number];

interface ModeTileProps {
    mode: Mode;
    index: number;
    selected: boolean;
    onSelect: () => void;
}

function ModeTile({ mode, index, selected, onSelect }: ModeTileProps) {
    const { t } = useTranslation("landing");

    return (
        <motion.li
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.4, ease: "easeOut", delay: 0.15 + index * 0.08 }}
        >
            <button
                type="button"
                aria-pressed={selected}
                onClick={onSelect}
                className={`flex size-full cursor-pointer flex-col justify-between text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 gap-3 rounded-2xl border px-4 py-3.5 backdrop-blur-sm transition-colors duration-300 ${
                    selected
                        ? "border-white/20 bg-white/[0.06] hover:border-white/30"
                        : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
                }`}
            >
                <span className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-sm font-semibold leading-snug text-[#f0f0f5]">
                        {t(mode.labelKey)}
                    </span>
                    {mode.badgeKey && (
                        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1">
                            <span
                                className="h-1.5 w-1.5 rounded-full bg-[#f0f0f5]"
                                aria-hidden="true"
                            />
                            <span className="whitespace-nowrap text-[9px] font-medium text-[#f0f0f5]">
                                {t(mode.badgeKey)}
                            </span>
                        </span>
                    )}
                </span>
                <span className="flex items-end justify-between gap-2">
                    <span className="text-xs text-[#f0f0f5]/50">{t(mode.hintKey)}</span>
                    <span className="text-[10px] tabular-nums text-[#f0f0f5]/25" aria-hidden="true">
                        {String(index + 1).padStart(2, "0")}
                    </span>
                </span>
            </button>
        </motion.li>
    );
}

function ModeShowcase() {
    const [selected, setSelected] = useState<Mode["id"]>("interview");
    const { t } = useTranslation("landing");

    return (
        <ul
            aria-label={t("features.modesLabel")}
            className="grid h-full grid-cols-1 gap-3 sm:grid-cols-2"
        >
            {MODES.map((mode, index) => (
                <ModeTile
                    key={mode.id}
                    mode={mode}
                    index={index}
                    selected={selected === mode.id}
                    onSelect={() => setSelected(mode.id)}
                />
            ))}
        </ul>
    );
}

function FeatureContent({ id }: { id: FeatureId }) {
    switch (id) {
        case "personalization":
            return <BlobatarMarquee />;
        case "assessment":
            return <ProgressSteps />;
        case "modes":
            return <ModeShowcase />;
    }
}

export function FeaturesSection() {
    const { t } = useTranslation("landing");

    return (
        <section id="features" className="relative w-full overflow-hidden bg-black py-14 md:py-20">
            <div
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-white/[0.03] via-black to-black"
                aria-hidden="true"
            />

            <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                <motion.header
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.5 }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="mb-16"
                >
                    <h2 className="mb-4 text-4xl font-bold text-[#f0f0f5] md:text-5xl">
                        {t("features.title")}
                    </h2>
                    <p className="max-w-2xl text-base leading-relaxed text-[#f0f0f5]/60 md:text-lg">
                        {t("features.subtitle")}
                    </p>
                </motion.header>

                <motion.div
                    variants={containerVariants}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true, amount: 0.1 }}
                    className="grid grid-cols-1 gap-6 md:grid-cols-2"
                >
                    {FEATURES.map((feature) => (
                        <FeatureCard
                            key={feature.id}
                            title={t(feature.titleKey)}
                            delay={feature.delay}
                            className={feature.span}
                            description={
                                feature.id === "assessment" ? undefined : t(feature.descriptionKey)
                            }
                        >
                            <FeatureContent id={feature.id} />
                        </FeatureCard>
                    ))}
                </motion.div>
                <div className="mt-6">
                    <LessonStagePreview />
                </div>
            </div>
        </section>
    );
}
