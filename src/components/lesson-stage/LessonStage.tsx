// ARCHITECT: оркестратор сцены урока: полоса-chrome, персонаж с репликой и колонка карточек. Сцена — не
// экран данных: без карточек репетитор по центру, с карточками уходит влево, а справа встаёт колонка.

import { useEffect, useState } from "react";
import type { RefObject } from "react";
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
    /** Признак финала: закрытый урок (plan.closed) или висящий офер закрепления. */
    readonly terminal: boolean;
    readonly wrapOffer: boolean;
    /** Действие урока в пути: кнопки финала заблокированы до смены плана. */
    readonly busy: boolean;
    readonly onOpenHistory: () => void;
    readonly onNewLesson: () => void;
    readonly onConsolidate: () => void;
    readonly onSwitchTutor: () => void;
    readonly historyButtonRef?: RefObject<HTMLButtonElement | null>;
    readonly switchButtonRef?: RefObject<HTMLButtonElement | null>;
}

const TRANSITION = { duration: DURATIONS.sceneTransition / 1000, ease: EASE.sceneShift };

/** Primary-действие финала: та же палитра, что у остальных главных кнопок приложения. */
const FINAL_PRIMARY_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl bg-[#f0f0f5] px-5 text-sm font-medium text-black transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5] focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#f0f0f5]/30";
/** Flat-действие финала: матовая поверхность системы карточек, без заливки. */
const FINAL_ACTION_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl border border-white/5 bg-white/[0.02] px-5 text-sm font-medium text-[#f0f0f5] transition-colors hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5] disabled:cursor-not-allowed disabled:text-[#f0f0f5]/30";
/** Тихая кнопка смены репетитора: живёт только в финале урока. */
const FINAL_QUIET_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl px-4 text-sm text-[#f0f0f5]/40 transition-colors hover:text-[#f0f0f5]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]/60";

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
    terminal,
    wrapOffer,
    busy,
    onOpenHistory,
    onNewLesson,
    onConsolidate,
    onSwitchTutor,
    historyButtonRef,
    switchButtonRef,
}: LessonStageProps) {
    const { t } = useTranslation("chat");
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
    const transient = stage === null ? null : TRANSIENT_BY_EVENT[stage.tutorEvent];
    // ARCHITECT: фаза ожидания ответа — listening: волна и дыхание работают, пока сервер ждёт ученика.
    // Одноразовая реакция (похвала/разбор) приоритетнее ожидания, иначе кивок и наклон были бы не видны.
    const phase: StagePhase =
        stage === null
            ? "idle"
            : isAwaiting
              ? "request"
              : transient === null && stage.expects !== "none"
                ? "awaiting_user"
                : "idle";
    const activeCard: ActiveCard | null = (() => {
        const card = stage?.cards.find((item) => item.kind === "quiz" && item.active);
        if (card === undefined || card.kind !== "quiz") return null;
        return {
            kind: ACTIVE_CARD_KIND[card.quizType],
            viewport: isDesktop ? "desktop" : "mobile",
        };
    })();
    const pose =
        stage === null
            ? IDLE_POSE
            : resolveStagePose({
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

    // ARCHITECT: финал — персонаж по центру (x=0), под репликой одна итоговая карточка, ниже действия конца
    // урока: «Новый урок» и тихая смена репетитора. Колонки сбоку нет, смены репетитора посреди урока нет.
    if (terminal || wrapOffer) {
        return (
            <div className="flex min-h-0 flex-1 flex-col gap-4 px-3 py-4 md:px-6 lg:gap-6">
                {stage !== null && (
                    <StageProgress
                        tutorName={tutor.name}
                        goal={stage.progress.goal}
                        rule={stage.progress.rule}
                        messagesLeft={stage.progress.messagesLeft}
                        completion={stage.progress.completion}
                        onOpenHistory={onOpenHistory}
                        historyButtonRef={historyButtonRef}
                    />
                )}

                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
                    <motion.div
                        className="flex w-full justify-center"
                        animate={{ x: 0 }}
                        transition={reducedMotion ? { duration: 0 } : TRANSITION}
                    >
                        <div className="flex h-[36dvh] justify-center lg:h-[42dvh] lg:max-h-[400px]">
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
                        className="max-w-prose whitespace-pre-wrap text-center text-base text-[#f0f0f5]/90 md:text-lg"
                    >
                        {tutorLine}
                    </p>

                    {/* ARCHITECT: одна итоговая карточка на всю ширину сцены: те же слова с сервера, что и в колонке. */}
                    {cards.words.length > 0 && (
                        <div className="w-full max-w-prose">
                            <StageCards
                                model={cards}
                                order={["wrap"]}
                                activeKind="wrap"
                                correctionIds={[]}
                                focusedCorrectionId={null}
                                reducedMotion={reducedMotion}
                            />
                        </div>
                    )}

                    <div className="flex w-full flex-col items-center gap-3">
                        <p className="text-center text-xs text-[#f0f0f5]/40">
                            {t(wrapOffer ? "wrap.offerHint" : "wrap.terminal")}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-3">
                            {wrapOffer && (
                                <button
                                    type="button"
                                    aria-label={t("wrap.consolidate")}
                                    disabled={busy}
                                    onClick={onConsolidate}
                                    className={FINAL_PRIMARY_BUTTON}
                                >
                                    {t("wrap.consolidate")}
                                </button>
                            )}
                            <button
                                type="button"
                                data-testid="stage-new-lesson-button"
                                aria-label={t("wrap.newLesson")}
                                disabled={busy}
                                onClick={onNewLesson}
                                className={FINAL_ACTION_BUTTON}
                            >
                                {t("wrap.newLesson")}
                            </button>
                            <button
                                ref={switchButtonRef}
                                type="button"
                                data-testid="stage-tutor-switch-button"
                                aria-label={t("tutorSwitch.open")}
                                onClick={onSwitchTutor}
                                className={FINAL_QUIET_BUTTON}
                            >
                                {t("tutorSwitch.open")}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (stage === null) return <StageEmpty />;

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
                onOpenHistory={onOpenHistory}
                historyButtonRef={historyButtonRef}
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
                    <div
                        data-testid="stage-cards-column"
                        className="thin-scroll relative min-h-0 max-h-[46dvh] overflow-y-auto lg:col-span-1 lg:max-h-none lg:max-w-md"
                    >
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
