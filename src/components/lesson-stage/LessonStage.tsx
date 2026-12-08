// ARCHITECT: оркестратор сцены урока: полоса-chrome, персонаж с репликой и колонка карточек. Сцена — не
// экран данных: без карточек репетитор по центру, с карточками уходит влево, а справа встаёт колонка.

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import { StudentAnnotation } from "@/components/lesson-stage/StudentAnnotation";
import { StageCards } from "@/components/lesson-stage/StageCards";
import type { StageCardsModel } from "@/components/lesson-stage/StageCards";
import { StageProgress } from "@/components/lesson-stage/StageProgress";
import { TutorPresence } from "@/components/lesson-stage/TutorPresence";
import type { StageDto, StageTutorEvent } from "@/lib/lesson-stage/contract";
import { resolveStagePose } from "@/lib/lesson-stage/pose";
import type { ActiveCard, StagePhase } from "@/lib/lesson-stage/pose";
import { BREAKPOINT, DURATIONS, EASE } from "@/lib/lesson-stage/tokens";
import { cn } from "@/lib/utils";
import type { Blobatar as BlobatarData } from "@/types/blobatar";

export interface LessonStageProps {
    readonly stage: StageDto | null;
    readonly tutor: Pick<BlobatarData, "name" | "traits">;
    /** Реплика репетитора: последний серверный текст или первое задание урока. */
    readonly tutorLine: string;
    readonly cards: StageCardsModel;
    /** Ответ в пути: на время ожидания фаза сцены — request. */
    readonly isAwaiting: boolean;
    readonly isLoading: boolean;
    readonly reducedMotion: boolean;
    readonly visible: boolean;
}

const TRANSITION = { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift };

// ARCHITECT: событие сервера -> одноразовая реакция сцены: похвала даёт кивок, разбор — наклон, подсказка
// — «озабоченность». Остальные события реакции не дают, поэтому живут в состоянии idle.
const TRANSIENT_BY_EVENT: Record<StageTutorEvent, "praised" | "correcting" | "concerned" | null> = {
    moderation: null,
    wrap: null,
    greeting: null,
    reveal: null,
    correction: "correcting",
    praise: "praised",
    task: null,
    hint: "concerned",
    idle: null,
};

// ARCHITECT: тип викторины -> вид активной карточки для взгляда персонажа.
const ACTIVE_CARD_KIND = {
    choice: "choice",
    "gap-fill": "gap",
    "word-order": "order",
} as const;

// ARCHITECT: поза состояния загрузки: персонаж в покое. Модульная константа — кадр загрузки не
// пересчитывает позу на каждый рендер.
const IDLE_POSE = resolveStagePose({
    event: "idle",
    expects: "none",
    activeCard: null,
    phase: "idle",
    isRecording: false,
    isComposing: false,
    audioPlaying: false,
    audioLevel: 0,
    transient: null,
    reducedMotion: false,
    visible: true,
});

/** Раскладка для направления взгляда: на узком экране карточка стоит под персонажем, а не справа. */
function useIsDesktop(): boolean {
    const [isDesktop, setIsDesktop] = useState(
        () => typeof window !== "undefined" && window.innerWidth >= BREAKPOINT.desktop
    );

    useEffect(() => {
        const onResize = () => setIsDesktop(window.innerWidth >= BREAKPOINT.desktop);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    return isDesktop;
}

/** Есть ли что показать в колонке: по message-payload; пустой stage.cards проверяет сам оркестратор. */
function cardsPresent(cards: StageCardsModel): boolean {
    return (
        cards.corrections.length > 0 ||
        cards.quiz !== null ||
        cards.vocabWord !== null ||
        (cards.terminal && cards.words.length > 0)
    );
}

/** Пустое состояние сцены: одна короткая строка без иллюстрации (§3.11). */
function StageEmpty() {
    const { t } = useTranslation("chat");

    return (
        <div className="flex min-h-0 flex-1 items-center justify-center px-3 py-4 md:px-6">
            <p className="text-sm text-[#f0f0f5]/40">{t("feed.resume")}</p>
        </div>
    );
}

export function LessonStage({
    stage,
    tutor,
    tutorLine,
    cards,
    isAwaiting,
    isLoading,
    reducedMotion,
    visible,
}: LessonStageProps) {
    // ARCHITECT: id разбора, к которому увёл клик по аннотации: колонка прокручивает и фокусирует его.
    const [focusedCorrectionId, setFocusedCorrectionId] = useState<string | null>(null);
    const isDesktop = useIsDesktop();

    // ARCHITECT: у сцены нет скелетона: состояние загрузки — сам репетитор в покое (project-rules §3.8).
    if (isLoading)
        return (
            <div className="flex min-h-0 flex-1 items-center justify-center px-3 py-4 md:px-6">
                <div className="aspect-square h-[36dvh] lg:h-[56dvh] lg:max-h-[520px]">
                    <TutorPresence
                        tutor={tutor}
                        pose={IDLE_POSE}
                        reducedMotion={reducedMotion}
                        visible={visible}
                        className="size-full"
                    />
                </div>
            </div>
        );
    if (stage === null) return <StageEmpty />;

    const transient = TRANSIENT_BY_EVENT[stage.tutorEvent];
    // ARCHITECT: фаза ожидания ответа — listening: волна и дыхание работают, пока сервер ждёт ученика.
    // Одноразовая реакция (похвала/разбор) приоритетнее ожидания, иначе кивок и наклон были бы не видны.
    const phase: StagePhase = isAwaiting
        ? "request"
        : transient === null && stage.expects !== "none"
          ? "awaiting_user"
          : "idle";
    const activeCard: ActiveCard | null = (() => {
        const card = stage.cards.find((item) => item.kind === "quiz" && item.active);
        if (card === undefined || card.kind !== "quiz") return null;
        return {
            kind: ACTIVE_CARD_KIND[card.quizType],
            viewport: isDesktop ? "desktop" : "mobile",
        };
    })();
    const pose = resolveStagePose({
        event: stage.tutorEvent,
        expects: stage.expects,
        activeCard,
        phase,
        isRecording: false,
        isComposing: false,
        audioPlaying: false,
        audioLevel: 0,
        transient,
        reducedMotion,
        visible,
    });
    const hasCards = stage.cards.length > 0 || cardsPresent(cards);

    // ARCHITECT: пустое состояние — только когда нет ни реплики, ни карточек (§3.11).
    if (tutorLine === "" && !hasCards) return <StageEmpty />;

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-3 py-4 md:px-6 lg:gap-6">
            <StageProgress
                tutorName={tutor.name}
                goal={stage.progress.goal}
                rule={stage.progress.rule}
                messagesLeft={stage.progress.messagesLeft}
                completion={stage.progress.completion}
            />

            <div
                className={cn(
                    "grid min-h-0 flex-1 grid-cols-1 gap-4 lg:gap-6",
                    hasCards && "lg:grid-cols-3"
                )}
            >
                <div
                    className={cn(
                        "flex min-h-0 flex-col items-center justify-center",
                        hasCards && "lg:col-span-2"
                    )}
                >
                    {/* ARCHITECT: позиция (x) — единственный трансформ обёртки: два трансформа на одном
                        элементе запрещены (§7.3). */}
                    <motion.div
                        className="flex w-full justify-center"
                        animate={{ x: hasCards ? -32 : 0 }}
                        transition={reducedMotion ? { duration: 0 } : TRANSITION}
                    >
                        {/* ARCHITECT: значения дублируют SIZES из tokens, произвольные dvh неизбежны
                            (шкалы Tailwind нет). */}
                        <div
                            className={cn(
                                "flex justify-center",
                                hasCards
                                    ? "h-[36dvh] lg:h-[42dvh] lg:max-h-[400px]"
                                    : "h-[36dvh] lg:h-[56dvh] lg:max-h-[520px]"
                            )}
                        >
                            <TutorPresence
                                tutor={tutor}
                                pose={pose}
                                reducedMotion={reducedMotion}
                                visible={visible}
                                className="aspect-square h-full"
                            />
                        </div>
                    </motion.div>

                    <p
                        aria-live="polite"
                        className="mt-4 max-w-prose whitespace-pre-wrap text-center text-base text-[#f0f0f5]/90 md:text-lg"
                    >
                        {tutorLine}
                    </p>

                    {/* ARCHITECT: фраза ученика под репликой, над колонкой карточек; источник — серверная
                        аннотация, клиент текст не реконструирует. */}
                    <div className="mt-3 w-full max-w-prose">
                        <StudentAnnotation
                            annotation={stage.annotation}
                            onFocusCorrection={setFocusedCorrectionId}
                            reducedMotion={reducedMotion}
                        />
                    </div>
                </div>

                {/* ARCHITECT: колонка существует только при карточках: без них сцена — один столбец по
                    центру. Волосяной разделитель с затуханием к краям отделяет сцену от колонки: desktop —
                    вертикальная линия слева, mobile — горизонтальная сверху. */}
                {hasCards && (
                    <div className="thin-scroll relative min-h-0 max-h-[46dvh] overflow-y-auto lg:col-span-1 lg:max-h-none lg:max-w-md">
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 hidden w-px bg-white/10 lg:block [mask-image:linear-gradient(to_bottom,transparent,black_15%,black_85%,transparent)]"
                        />
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/10 lg:hidden [mask-image:linear-gradient(to_right,transparent,black_15%,black_85%,transparent)]"
                        />
                        <StageCards
                            model={cards}
                            order={stage.cards.map((card) => card.kind)}
                            activeKind={stage.cards.find((card) => card.active)?.kind ?? null}
                            correctionIds={
                                stage.annotation?.spans.map((span) => span.correctionId) ?? []
                            }
                            focusedCorrectionId={focusedCorrectionId}
                            reducedMotion={reducedMotion}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
