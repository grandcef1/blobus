import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Languages, Lightbulb, RotateCcw } from "lucide-react";
import { Identity } from "@/live/Identity";
import { galleryCopy, galleryLocale } from "@/live/galleryCopy";
import type { PrimaryTutorId } from "@/live/profiles";
import { OrderBoard, type Turn } from "./preview/OrderBoard";
import "./preview/preview.css";

interface LessonStagePreviewProps {
    tutorId: PrimaryTutorId;
    cta: ReactNode;
    onInteract?: () => void;
}

const poses = { order: "waiting", fix: "correcting", snack: "listening", done: "finished" };
type Help = "translation" | "hint";

export function LessonStagePreview({ tutorId, cta, onInteract }: LessonStagePreviewProps) {
    const { t, i18n } = useTranslation("landingPreview");
    const [turn, setTurn] = useState<Turn>({ step: "order" });
    const [help, setHelp] = useState<Help | null>(null);
    const question = useRef<HTMLParagraphElement>(null);
    const focusNext = useRef(false);
    const [name] = galleryCopy[galleryLocale(i18n.language)].tutors[tutorId];
    const { step } = turn;
    const canHint = step === "order" || step === "snack";
    const advance = (next: Turn) => {
        focusNext.current = next.step !== step;
        setHelp(null);
        setTurn(next);
        if (next.step !== "order") onInteract?.();
    };
    useLayoutEffect(() => {
        if (focusNext.current) question.current?.focus({ preventScroll: true });
        focusNext.current = false;
    }, [step]);

    function toggle(next: Help) {
        setHelp(help === next ? null : next);
        if (help !== next) onInteract?.();
    }

    return (
        <section
            id="lesson"
            className="landing-block lesson-preview scroll-mt-12 outline-none"
            aria-labelledby="sample-title"
            tabIndex={-1}
        >
            <header className="flex items-center justify-between gap-4">
                <div>
                    <p className="mb-2 text-sm text-[#b4b4bb]">
                        {t("demo")} <span aria-hidden>·</span> {name}
                    </p>
                    <h2 className="landing-title" id="sample-title">
                        {t("title")}
                    </h2>
                </div>
                <button
                    type="button"
                    className="lp-tool shrink-0"
                    onClick={() => advance({ step: "order" })}
                    aria-label={t("restart")}
                    title={t("restart")}
                >
                    <RotateCcw size={17} aria-hidden />
                    <span className="hidden sm:inline">{t("restart")}</span>
                </button>
            </header>
            <div className="lp-stage">
                <div className="flex min-w-0 flex-col items-center text-center">
                    <div className="lp-figure">
                        <Identity id={tutorId} name={name} scripted state={poses[step]} />
                    </div>
                    <p
                        lang="en"
                        className="lp-question"
                        ref={question}
                        tabIndex={-1}
                        aria-live="polite"
                    >
                        {t(`question.${step}`)}
                    </p>
                    <div className="mt-1 flex">
                        <button
                            type="button"
                            className="lp-tool"
                            aria-expanded={help === "translation"}
                            aria-controls="sample-help"
                            onClick={() => toggle("translation")}
                        >
                            <Languages size={17} aria-hidden />
                            {t("translate")}
                        </button>
                        {canHint && (
                            <button
                                type="button"
                                className="lp-tool"
                                aria-expanded={help === "hint"}
                                aria-controls="sample-help"
                                onClick={() => toggle("hint")}
                            >
                                <Lightbulb size={17} aria-hidden />
                                {t("hint")}
                            </button>
                        )}
                    </div>
                    <p id="sample-help" className="lp-support" aria-live="polite">
                        {help === "translation" && t(`translation.${step}`)}
                        {help === "hint" && canHint && t(`support.${step}`)}
                    </p>
                </div>
                <OrderBoard key={step} turn={turn} advance={advance} cta={cta} />
            </div>
        </section>
    );
}
