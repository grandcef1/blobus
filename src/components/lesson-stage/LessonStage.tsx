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
import { Skeleton } from "@/components/ui/skeleton";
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

/** Скелетон повторяет форму сцены: полоса, персонаж по центру и колонка справа. */
function StageSkeleton() {
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-6 px-3 py-4 md:px-6" aria-busy="true">
            <Skeleton className="h-14 w-full rounded-2xl" />
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="flex items-center justify-center lg:col-span-2">
                    <Skeleton className="size-56 rounded-full" />
                </div>
                <Skeleton className="h-40 w-full rounded-2xl" />
            </div>
        </div>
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

    if (isLoading) return <StageSkeleton />;
    if (stage === null) return <StageEmpty />;

    const transient = TRANSIENT_BY_EVENT[stage.tutorEvent];
    // ARCHITECT: фаза ожидания ответа — listening: кольца и дыхание работают, пока сервер ждёт ученика.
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
                wordsLearned={stage.progress.wordsLearned}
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
                    {/* ARCHITECT: позиция (x) и scale — на разных вложенных обёртках: два трансформа на одном
                        элементе запрещены (§7.3). */}
                    <motion.div
                        className="flex w-full justify-center"
                        animate={{ x: hasCards ? -32 : 0 }}
                        transition={reducedMotion ? { duration: 0 } : TRANSITION}
                    >
                        <motion.div
                            // ARCHITECT: произвольные dvh, шкалы Tailwind нет; на мобильном персонаж ниже, от lg
                            // сохраняется прежнее поведение desktop.
                            className={cn(
                                "flex justify-center",
                                hasCards
                                    ? "h-[32dvh] lg:h-[34dvh] lg:max-h-[300px]"
                                    : "h-[32dvh] lg:h-[46dvh] lg:max-h-[420px]"
                            )}
                            animate={{ scale: hasCards ? 0.85 : 1 }}
                            transition={reducedMotion ? { duration: 0 } : TRANSITION}
                        >
                            <TutorPresence
                                tutor={tutor}
                                pose={pose}
                                reducedMotion={reducedMotion}
                                visible={visible}
                                className="aspect-square h-full"
                            />
                        </motion.div>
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

                {/* ARCHITECT: колонка существует только при карточках: без них сцена — один столбец по центру. */}
                {hasCards && (
                    <div className="min-h-0 max-h-[46dvh] overflow-y-auto lg:col-span-1 lg:max-h-none lg:max-w-md">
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
