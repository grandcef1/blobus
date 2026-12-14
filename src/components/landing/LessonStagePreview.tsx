import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { Flag, RotateCcw } from "lucide-react";
import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";
import { StudentAnnotation } from "@/components/lesson-stage/StudentAnnotation";
import { TranslateToggle } from "@/components/lesson-stage/TranslateToggle";
import { TutorPresence } from "@/components/lesson-stage/TutorPresence";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { resolveStagePose, type TransientState } from "@/lib/lesson-stage/pose";
import { CHROME_RADIUS, CHROME_SURFACE } from "@/lib/chrome";
import { cn } from "@/lib/utils";
import { LessonExercise } from "./LessonExercise";

const progress = { correction: 0.25, quiz: 0.5, word: 0.75, result: 1 };
export type Phase = keyof typeof progress;
const tutor = MOCK_BLOBATARS.find((item) => item.id === "nova") ?? MOCK_BLOBATARS[0];
const annotation = {
    text: "I go to the cinema last Saturday.",
    spans: [{ start: 2, end: 4, fragment: "go", correctionId: "verb" }],
};

export function LessonStagePreview() {
    const { t } = useTranslation("landing");
    const [phase, setPhase] = useState<Phase>("correction");
    const [reaction, react] = useState<TransientState | null>(null);
    const scene = useRef<HTMLDivElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const visible = useInView(scene);
    const reducedMotion = Boolean(useReducedMotion());
    const desktop = useMediaQuery("(min-width: 1024px)");
    const quiz = phase === "quiz";
    const pose = resolveStagePose({
        event: quiz ? "task" : "idle",
        expects: quiz ? "choice" : "none",
        activeCard: quiz ? { kind: "choice", viewport: desktop ? "desktop" : "mobile" } : null,
        phase: quiz && !reaction ? "awaiting_user" : "idle",
        isRecording: false,
        isComposing: false,
        audioPlaying: false,
        audioLevel: 0,
        transient:
            reaction ??
            (phase === "correction" ? "correcting" : phase === "result" ? "wrap" : null),
        reducedMotion,
        visible,
    });
    const focusCard = () => {
        panel.current?.focus({ preventScroll: true });
        panel.current?.scrollIntoView({
            block: "nearest",
            behavior: reducedMotion ? "instant" : "smooth",
        });
    };
    const move = (next: Phase) => {
        react(null);
        setPhase(next);
        if (next !== "correction") panel.current?.focus({ preventScroll: true });
    };
    return (
        <section
            ref={scene}
            id="lesson"
            tabIndex={-1}
            aria-label={t("features.cards.chat.description")}
            className="isolate rounded-3xl border border-white/10 bg-black p-3 focus:outline-none md:col-span-2 md:p-5"
        >
            <div className={cn(CHROME_SURFACE, CHROME_RADIUS.strip, "px-4 pt-2 pb-3")}>
                <div className="flex items-center gap-3 text-sm">
                    <span className="shrink-0 font-medium">{tutor.name}</span>
                    <h3 className="min-w-0 flex-1 truncate border-l border-white/10 pl-3 text-white/75">
                        {t("features.cards.chat.title")}
                    </h3>
                    <span className="hidden text-xs text-white/55 sm:block">Past Simple</span>
                    <button
                        type="button"
                        onClick={() => move("correction")}
                        aria-label={t("demo.restart")}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl text-xs text-white/60 hover:text-white focus-visible:ring-2 active:bg-white/10"
                    >
                        <RotateCcw size={16} aria-hidden="true" />
                        <span className="hidden md:inline">{t("demo.restart")}</span>
                    </button>
                </div>
                <div aria-hidden="true" className="flex items-center gap-2.5">
                    <div className="h-0.5 flex-1 rounded-full bg-white/10">
                        <motion.div
                            initial={false}
                            animate={{ width: `${progress[phase] * 100}%` }}
                            transition={{ duration: reducedMotion ? 0 : 0.25 }}
                            className="relative h-full rounded-full bg-white/60"
                        >
                            <span className="absolute right-0 top-1/2 size-1.5 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow-[0_0_6px_#ffffff66]" />
                        </motion.div>
                    </div>
                    <Flag
                        className={
                            phase === "result"
                                ? "size-3.5 fill-white text-white"
                                : "size-3.5 text-white/50"
                        }
                        strokeWidth={1.75}
                    />
                </div>
            </div>
            <div className="grid items-center px-1 pb-1 pt-4 sm:px-4 sm:pt-6 lg:min-h-128 lg:grid-cols-3 lg:py-5">
                <div className="relative flex flex-col items-center pb-1 lg:col-span-2 lg:pb-0 lg:pr-6">
                    <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(closest-side,rgba(218,218,250,0.06),transparent)]" />
                    <TutorPresence
                        tutor={tutor}
                        pose={pose}
                        reducedMotion={reducedMotion}
                        visible={visible}
                        className="size-48 sm:size-64 lg:size-88"
                    />
                    <div className="mt-2 max-w-prose text-center lg:mt-4 lg:min-h-28">
                        <div className="mx-auto max-w-sm">
                            <p
                                lang="en"
                                className="text-balance text-lg font-medium leading-snug tracking-tight md:text-xl"
                            >
                                {t(`demo.line.${phase}`)}
                            </p>
                            <TranslateToggle text={t(`demo.translation.${phase}`)} />
                        </div>
                        {phase === "correction" && (
                            <StudentAnnotation
                                annotation={annotation}
                                onFocusCorrection={focusCard}
                                reducedMotion={reducedMotion}
                            />
                        )}
                    </div>
                </div>
                <div
                    ref={panel}
                    tabIndex={-1}
                    aria-label={t(`demo.title.${phase}`)}
                    role="group"
                    className="scroll-mt-24 pt-2 outline-none focus-visible:border-white/40 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
                >
                    <LessonExercise key={phase} phase={phase} move={move} react={react} />
                </div>
            </div>
        </section>
    );
}
