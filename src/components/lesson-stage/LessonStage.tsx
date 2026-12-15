// ARCHITECT: оркестратор сцены урока: полоса-chrome, персонаж с репликой и колонка карточек. Сцена — не
// экран данных: персонаж и реплика стоят на одной вертикальной оси центра колонки сцены, а справа встаёт
// колонка карточек (§ ТЗ-16).

import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { StudentAnnotation } from "@/components/lesson-stage/StudentAnnotation";
import {
    StageCards,
    firstPendingSection,
    useCorrectHold,
} from "@/components/lesson-stage/StageCards";
import type { StageCardsModel } from "@/components/lesson-stage/StageCards";
import { StageProgress } from "@/components/lesson-stage/StageProgress";
import { TranslateToggle } from "@/components/lesson-stage/TranslateToggle";
import { TutorPresence } from "@/components/lesson-stage/TutorPresence";
import { TheoryCard } from "@/components/lesson-stage/TheoryCard";
import type { ChatRuleTheory } from "@/api/chat";
import type { StageDto, StageTutorEvent } from "@/lib/lesson-stage/contract";
import { resolveStagePose } from "@/lib/lesson-stage/pose";
import type { ActiveCard, StagePhase, TransientState } from "@/lib/lesson-stage/pose";
import { BREAKPOINT, SCROLL } from "@/lib/lesson-stage/tokens";
import { cn } from "@/lib/utils";
import type { Blobatar as BlobatarData } from "@/types/blobatar";

export interface LessonStageProps {
    readonly theory?: ChatRuleTheory;
    readonly theoryRule?: string;
    readonly stage: StageDto | null;
    readonly tutor: Pick<BlobatarData, "name" | "traits">;
    /** Реплика репетитора: последний серверный текст или первое задание урока. */
    readonly tutorLine: string;
    /** Задание хода отдельным блоком: null — задания нет (§ ТЗ-18). */
    readonly task: string | null;
    /** Перевод задания: null — перевода нет (§ ТЗ-18). */
    readonly taskTranslation: string | null;
    readonly cards: StageCardsModel;
    /** Ответ в пути: на время ожидания фаза сцены — request. */
    readonly isAwaiting: boolean;
    readonly isLoading: boolean;
    readonly reducedMotion: boolean;
    readonly visible: boolean;
    /** Признак финала: урок закрыт или офер закрепления висит — новых ходов не будет. */
    readonly terminal: boolean;
    /** Действие урока в пути: кнопки финала заблокированы до смены плана. */
    readonly busy: boolean;
    readonly lessonQuota?: "daily" | "monthly" | null;
    readonly studentText?: string;
    readonly onOpenHistory: () => void;
    readonly onNewLesson: () => void;
    readonly onSwitchTutor: () => void;
    readonly historyButtonRef?: RefObject<HTMLButtonElement | null>;
    readonly switchButtonRef?: RefObject<HTMLButtonElement | null>;
}

/** Primary-действие финала: та же палитра, что у остальных главных кнопок приложения. */
const FINAL_PRIMARY_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl bg-[#f0f0f5] px-5 text-sm font-medium text-black transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5] focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#f0f0f5]/30";
/** Тихая кнопка и тихая ссылка финала: смена репетитора и переход к словам. */
const FINAL_QUIET_BUTTON =
    "flex min-h-11 items-center justify-center rounded-xl px-4 text-sm text-[#f0f0f5]/40 transition-colors hover:text-[#f0f0f5]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]/60";

// ARCHITECT: событие сервера -> одноразовая реакция сцены: похвала даёт кивок и радость, разбор — наклон и
// знающую позу, подсказка «озабоченность», раскрытие ответа удивление, приветствие и финал — согласие
// головой. Модерация и учебные события реакции не дают: их читает состояние сцены (условия, пауза).
const TRANSIENT_BY_EVENT: Record<StageTutorEvent, TransientState | null> = {
    moderation: null,
    wrap: "wrap",
    greeting: "greeting",
    reveal: "surprised",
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

/** Пустое состояние сцены: одна короткая строка без иллюстрации (§3.11). */
function StageEmpty() {
    const { t } = useTranslation("chat");

    return (
        <div className="flex min-h-0 flex-1 items-center justify-center px-3 py-4 md:px-6">
            <p className="text-sm text-[#f0f0f5]/40">{t("feed.resume")}</p>
        </div>
    );
}

/**
 * Реплика репетитора: строки идут позиционным ритмом — первая (реакция модели или сервера) основная, каждая
 * следующая (задание и перевод, дописанные сервером) тише. Пустые строки пропускаются, поэтому перевод строки в
 * тексте задаёт ритм, а не эвристика по языку (§ ТЗ-16). Выравнивание и меру задаёт родительский блок.
 */
function ReplyLines({ text }: { readonly text: string }) {
    const lines = text.split("\n").filter((line) => line.trim() !== "");

    return (
        <>
            {lines.map((line, index) => (
                <p
                    key={index}
                    className={
                        index === 0
                            ? "text-pretty text-base font-medium leading-relaxed tracking-tight text-[#f0f0f5]/90 md:text-lg"
                            : "mt-2 text-sm leading-relaxed text-[#f0f0f5]/60 md:text-base"
                    }
                >
                    {line}
                </p>
            ))}
        </>
    );
}

/**
 * Задание хода отдельным блоком: единый стиль, тише реплики. Перевод скрыт за кнопкой «Перевод» — задание и
 * перевод не склеиваются в прозе (§ ТЗ-18). Пустое задание блок не рисует.
 */
function TutorTask({
    task,
    taskTranslation,
}: {
    readonly task: string | null;
    readonly taskTranslation: string | null;
}) {
    const { t } = useTranslation("chat");

    if (task === null) return null;

    return (
        <div className="mt-2 rounded-2xl border border-white/5 bg-white/[0.02] p-2.5 text-pretty md:mt-4 md:p-4">
            <p className="mb-1 text-xs text-[#f0f0f5]/50 md:mb-2">{t("task.label")}</p>
            <p className="text-base font-medium leading-snug text-[#f0f0f5] md:text-lg md:leading-relaxed">
                {task}
            </p>
            {taskTranslation !== null && <TranslateToggle text={taskTranslation} />}
        </div>
    );
}

export function LessonStage({
    theory,
    theoryRule = "",
    stage,
    tutor,
    tutorLine,
    task,
    taskTranslation,
    cards,
    isAwaiting,
    isLoading,
    reducedMotion,
    visible,
    terminal,
    busy,
    lessonQuota = null,
    studentText,
    onOpenHistory,
    onNewLesson,
    onSwitchTutor,
    historyButtonRef,
    switchButtonRef,
}: LessonStageProps) {
    const { t } = useTranslation("chat");
    // ARCHITECT: id разбора, к которому увёл клик по аннотации: колонка прокручивает и фокусирует его.
    const [focusedCorrectionId, setFocusedCorrectionId] = useState<string | null>(null);
    // ARCHITECT: закрытые кнопкой «Понятно» разборы живут до смены источника хода: новый ответ сервера
    // (другой serverId) открывает очередь заново, а в текущем ходу разбор пропускается.
    const [dismissed, setDismissed] = useState<{
        readonly sourceId: string | null;
        readonly keys: readonly string[];
    }>({ sourceId: cards.sourceId, keys: [] });
    const dismissedKeys = dismissed.sourceId === cards.sourceId ? dismissed.keys : [];
    const dismiss = (key: string): void =>
        setDismissed({ sourceId: cards.sourceId, keys: [...dismissedKeys, key] });
    const isDesktop = useIsDesktop();
    // ARCHITECT: верный ответ держит карточку задания видимой и в колонке: очередь не продвигается, пока
    // bloom не отыграет (§ ТЗ-20). Хук тот же, что у StageCards, поэтому видимость и очередь не разойдутся.
    const quizHold = useCorrectHold(cards);

    // ARCHITECT: авто-скролл сцены: новая реплика или карточка мягко уводит взгляд вниз, но не спорит с
    // учеником — пока он читает выше (ручной скролл вверх), сцена стоит на месте.
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const userReadsAbove = useRef(false);
    const columnRef = useRef<HTMLDivElement | null>(null);
    const columnReadsAbove = useRef(false);
    const readIdleTimer = useRef<number | null>(null);
    const lastScrollTop = useRef(0);
    // Последний показанный ход сцены: реплика + число карточек. Первый кадр лишь запоминается.
    const lastSceneTurn = useRef<{ readonly line: string; readonly cards: string } | null>(null);
    const stageCardCount = JSON.stringify([
        cards.sourceId,
        stage?.cards,
        task,
        taskTranslation,
        stage?.annotation,
        dismissedKeys,
    ]);

    const handleSceneScroll = (): void => {
        const node = scrollRef.current;

        if (node === null) return;

        // Вниз (в том числе программный скролл к низу) чтением не считается: флаг ставит только движение вверх.
        const delta = node.scrollTop - lastScrollTop.current;

        lastScrollTop.current = node.scrollTop;

        if (delta > -SCROLL.readUpDeltaPx) return;

        userReadsAbove.current = true;

        if (readIdleTimer.current !== null) window.clearTimeout(readIdleTimer.current);

        readIdleTimer.current = window.setTimeout(() => {
            userReadsAbove.current = false;
        }, SCROLL.readIdleMs);
    };

    useEffect(
        () => () => {
            if (readIdleTimer.current !== null) window.clearTimeout(readIdleTimer.current);
        },
        []
    );

    // ARCHITECT: высоту браузер пересчитал к моменту эффекта, поэтому scrollHeight в зависимостях не нужен:
    // содержимое сцены меняют новая реплика (tutorLine) и новая карточка (stage.cards). Первый кадр сцены
    // только запоминается — вход в чат сцену не прокручивает, вниз уводит лишь новый ход (и повторный прогон
    // эффекта с тем же кадром ничего не делает: StrictMode не даёт прыжка).
    useEffect(() => {
        const node = scrollRef.current;

        if (node === null) return;

        const turn = { line: tutorLine, cards: stageCardCount };

        if (lastSceneTurn.current?.line === turn.line && lastSceneTurn.current.cards === turn.cards)
            return;

        const isFirstScene = lastSceneTurn.current === null;

        lastSceneTurn.current = turn;

        if ((isFirstScene && node.scrollHeight <= node.clientHeight) || userReadsAbove.current)
            return;

        node.scrollTo?.({
            top: node.scrollHeight,
            behavior: reducedMotion ? "auto" : "smooth",
        });
    }, [tutorLine, stageCardCount, reducedMotion]);

    useEffect(() => {
        const node = columnRef.current;
        if (node === null || node.scrollHeight <= node.clientHeight || columnReadsAbove.current)
            return;
        node.scrollTo?.({ top: node.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
    }, [stageCardCount, lessonQuota, reducedMotion]);

    // Отложенный контент (перевод, смена карточки, клавиатура) может создать прокрутку уже после рендера.
    useEffect(() => {
        if (typeof ResizeObserver === "undefined") return;
        const observers: ResizeObserver[] = [];
        for (const [node, reading] of [
            [scrollRef.current, userReadsAbove],
            [columnRef.current, columnReadsAbove],
        ] as const) {
            if (!node) continue;
            const observer = new ResizeObserver(() => {
                if (!reading.current && node.scrollHeight > node.clientHeight) {
                    node.scrollTo?.({
                        top: node.scrollHeight,
                        behavior: reducedMotion ? "auto" : "smooth",
                    });
                }
            });
            observer.observe(node);
            for (const child of node.children) observer.observe(child);
            observers.push(observer);
        }
        return () => observers.forEach((observer) => observer.disconnect());
    }, [stageCardCount, tutorLine, isLoading, terminal, reducedMotion, isDesktop]);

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
    // ARCHITECT: промах викторины — состояние сцены, а не серверное событие: ответ неверен и ещё не раскрыт,
    // значит репетитор сомневается (unsure), а не читает разбор. Раскрытый ответ удивления не перебивает.
    const missTransient: TransientState | null =
        cards.quizState !== null && !cards.quizState.correct && !cards.quizState.revealed
            ? "wrong"
            : null;
    const transient: TransientState | null =
        stage === null ? null : (TRANSIENT_BY_EVENT[stage.tutorEvent] ?? missTransient);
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

    // ARCHITECT: очередь карточек решает видимость колонки: пустая очередь убирает колонку сцены. Пока идёт
    // удержание верного ответа, колонка ещё нужна — карточка задания на экране.
    const pendingSection = firstPendingSection(cards, dismissedKeys);
    const hasCards = pendingSection !== null || quizHold;
    const showExercise =
        !terminal && !quizHold && pendingSection?.kind === "quiz" && focusedCorrectionId === null;
    const visibleTask = quizHold || terminal ? null : showExercise ? t("quiz.invitation") : task;
    const visibleTranslation = visibleTask === task ? taskTranslation : null;
    // ARCHITECT: в финале колонка нужна и без карточки: под карточкой итога живёт панель действий конца урока.
    const columnVisible = hasCards || terminal;
    // ARCHITECT: финал мягкий: урока больше не продлевают, поэтому панель предлагает новый урок, слова и смену
    // репетитора. Одна разметка на два места: под карточкой итога в колонке и под репликой, когда серверного
    // stage нет и колонки тоже.
    const finalActions = terminal ? (
        <div className="flex flex-col gap-2">
            <p className="text-center text-xs text-[#f0f0f5]/40">{t("wrap.softFinish")}</p>
            <button
                type="button"
                data-testid="stage-new-lesson-button"
                aria-label={t("wrap.newLesson")}
                disabled={busy}
                onClick={onNewLesson}
                className={FINAL_PRIMARY_BUTTON}
            >
                {t("wrap.newLesson")}
            </button>
            {lessonQuota !== null && (
                <p
                    role="status"
                    className="rounded-xl border border-white/5 p-4 text-sm leading-relaxed text-[#f0f0f5]/70"
                >
                    {t(lessonQuota === "monthly" ? "quota.monthlyLesson" : "quota.dailyLesson")}{" "}
                    <Link
                        to="/app/billing"
                        className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-[#f0f0f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                        {t("quota.plans")}
                    </Link>
                </p>
            )}
            <Link
                to="/app/vocabulary"
                data-testid="stage-vocabulary-link"
                className={FINAL_QUIET_BUTTON}
            >
                {t("wrap.toVocabulary")}
            </Link>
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
    ) : null;

    // ARCHITECT: пустой сцены нет, пока есть реплика или очередь карточек: без серверного stage персонаж
    // стоит по центру с репликой, без полосы и колонки (§ старт не пустой).
    if (stage === null) {
        if (tutorLine === "" && task === null && !columnVisible) return <StageEmpty />;

        return (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-3 py-4 md:px-6">
                <div className="flex h-[36dvh] justify-center lg:h-[56dvh] lg:max-h-[520px]">
                    <TutorPresence
                        tutor={tutor}
                        pose={IDLE_POSE}
                        reducedMotion={reducedMotion}
                        visible={visible}
                        className="aspect-square h-full"
                    />
                </div>

                {tutorLine !== "" && (
                    <div aria-live="polite" className="w-full max-w-prose text-left">
                        <ReplyLines text={tutorLine} />
                        {theory !== undefined && <TheoryCard theory={theory} rule={theoryRule} />}
                        <TutorTask task={visibleTask} taskTranslation={visibleTranslation} />
                    </div>
                )}

                {tutorLine === "" && visibleTask !== null && (
                    <div aria-live="polite" className="w-full max-w-prose text-left">
                        {theory !== undefined && <TheoryCard theory={theory} rule={theoryRule} />}
                        <TutorTask task={visibleTask} taskTranslation={visibleTranslation} />
                    </div>
                )}

                {finalActions !== null && (
                    <div className="mt-4 w-full max-w-prose">{finalActions}</div>
                )}
            </div>
        );
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 pt-1 md:px-6 md:pt-[94px]">
            {/* ARCHITECT: на desktop верхний отступ = кромка полосы 8 + её высота 78 + зазор 8 = 94: полоса
                вынесена из потока (fixed), и сцена начинается сразу под ней. На mobile отступ прежний (py-4),
                потому что полоса стоит в контенте и задаёт высоту сама. */}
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
                    "grid min-h-0 flex-1 grid-cols-1 gap-2 lg:gap-6",
                    columnVisible && "lg:grid-cols-3"
                )}
            >
                <div
                    ref={columnVisible && !isDesktop ? undefined : scrollRef}
                    onScroll={columnVisible && !isDesktop ? undefined : handleSceneScroll}
                    className={cn(
                        "thin-scroll flex min-h-0 flex-col items-center overflow-y-auto",
                        columnVisible && "max-lg:overflow-hidden lg:col-span-2"
                    )}
                >
                    {/* ARCHITECT: содержимое центрируется через my-auto: когда места мало, оно прижимается к
                        верху и прокручивается, а не наезжает на полосу (§ ТЗ-18). */}
                    <div
                        className={cn(
                            "my-auto flex w-full flex-col items-center py-2",
                            columnVisible && "max-lg:h-full max-lg:min-h-0 max-lg:py-0"
                        )}
                    >
                        {/* ARCHITECT: одна ось центра персонажа и реплики: без карточек и с карточками персонаж
                            стоит по центру колонки сцены, а колонка карточек встаёт справа (§ ТЗ-16). */}
                        {/* ARCHITECT: значения дублируют SIZES из tokens, произвольные dvh неизбежны
                            (шкалы Tailwind нет). */}
                        <div
                            className={cn(
                                "flex justify-center",
                                columnVisible
                                    ? "max-lg:h-[clamp(48px,32%,124px)] max-lg:shrink-0 lg:h-[42dvh] lg:max-h-[400px]"
                                    : "h-[36dvh] lg:h-[56dvh] lg:max-h-[520px]"
                            )}
                        >
                            <TutorPresence
                                tutor={tutor}
                                pose={pose}
                                reducedMotion={reducedMotion}
                                visible={visible}
                                className="aspect-square h-[112%] max-w-full self-center"
                            />
                        </div>

                        <div
                            ref={columnVisible && !isDesktop ? scrollRef : undefined}
                            onScroll={columnVisible && !isDesktop ? handleSceneScroll : undefined}
                            aria-live="polite"
                            className={cn(
                                "mt-5 w-full min-w-0 max-w-prose text-left lg:mt-6",
                                columnVisible &&
                                    "thin-scroll max-lg:mt-0 max-lg:overflow-y-auto max-lg:[&>p]:text-sm max-lg:[&>p]:leading-snug"
                            )}
                        >
                            <ReplyLines text={tutorLine} />
                            {theory !== undefined && (
                                <TheoryCard theory={theory} rule={theoryRule} />
                            )}
                            <TutorTask task={visibleTask} taskTranslation={visibleTranslation} />
                        </div>
                    </div>
                </div>

                {/* ARCHITECT: колонка существует, пока очередь карточек не пуста: одна карточка по центру высоты,
                    отступ от разделителя на desktop и сверху на mobile. Действия финала живут под карточкой
                    итога внутри той же колонки, а не под персонажем. Волосяной разделитель с затуханием к краям
                    отделяет сцену от колонки: desktop — вертикальная линия слева, mobile — горизонтальная сверху. */}
                {columnVisible && (
                    <div
                        ref={columnRef}
                        onScroll={(event) => {
                            const node = event.currentTarget;
                            columnReadsAbove.current =
                                node.scrollHeight - node.clientHeight - node.scrollTop > 24;
                        }}
                        data-testid="stage-cards-column"
                        className="thin-scroll relative flex min-h-0 max-h-[27dvh] flex-col overflow-y-auto pt-2 lg:py-4 lg:col-span-1 lg:max-h-none lg:max-w-md lg:pl-6 [&>div]:shrink-0 [&>div]:flex-none [&>div]:overflow-visible lg:[&>div:first-of-type]:mt-auto lg:[&>div:last-child]:mb-auto"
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
                            correctionIds={
                                stage.annotation?.spans.map((span) => span.correctionId) ?? []
                            }
                            focusedCorrectionId={focusedCorrectionId}
                            dismissedKeys={dismissedKeys}
                            onDismiss={dismiss}
                            reducedMotion={reducedMotion}
                        />

                        {/* ARCHITECT: панель действий конца урока стоит под карточкой итога в колонке: «Новый
                            урок», тихий переход к словам и тихая смена репетитора. */}
                        {finalActions !== null && <div className="mt-4">{finalActions}</div>}
                    </div>
                )}
            </div>
            {!terminal && (
                <div className="mx-auto w-full max-w-3xl shrink-0 rounded-2xl border border-white/5 bg-[#101012]/80 px-3 py-1.5 backdrop-blur-md empty:hidden">
                    <StudentAnnotation
                        annotation={
                            (studentText && stage.annotation?.text !== studentText
                                ? null
                                : stage.annotation) ??
                            (studentText ? { text: studentText, spans: [] } : null)
                        }
                        onFocusCorrection={setFocusedCorrectionId}
                        reducedMotion={reducedMotion}
                    />
                </div>
            )}
        </div>
    );
}
