// ARCHITECT: чистая логика визуала репетитора: состояние сцены -> поза блобатара, взгляд,
// дыхание, кольца и одноразовая реакция. Без DOM, времени и случайности — тот же вход всегда
// даёт тот же выход, поэтому компонент не хранит визуальных правил и легко тестируется.

import {
    happy,
    idle,
    love,
    mad,
    sad,
    scared,
    shy,
    sick,
    sleepy,
    smug,
    surprised,
    thinking,
    unsure,
    wink,
} from "blobatar/expression";
import type { Expression } from "blobatar/expression";
import type { Animate } from "blobatar";

import type { OneShot, PoseOutput, StageState } from "./pose";

// ARCHITECT: ровно значения пакета `blobatar/expression` (14 поз, версия 2.7.0). Это allowlist:
// выход функции обязан лежать в нём, чтобы опечатка не отдала блобатару чужую позу.
export const BLOBATAR_EXPRESSIONS = [
    idle,
    happy,
    sad,
    mad,
    surprised,
    wink,
    sleepy,
    smug,
    unsure,
    scared,
    love,
    shy,
    sick,
    thinking,
] as const;

// ARCHITECT: у пакета нет отдельных поз для «внимательного», «говорящего» и «сосредоточенного»,
// поэтому эти состояния берут ближайшую доступную позу (нейтральную `idle`): радость -> `happy`,
// задумчивость -> `thinking`, озабоченность -> `sad`. Смысл коррекции передают наклон и взгляд, а не
// выражение: `sleepy` читался бы как уставший репетитор.
const EXPRESSION_BY_STATE: Record<StageState, Expression> = {
    idle,
    listening: idle,
    thinking,
    speaking: idle,
    praised: happy,
    correcting: idle,
    concerned: sad,
    paused: idle,
};

// ARCHITECT: gaze-переменные блобатара (`--mo-track-x/y`) — безразмерные CSS-числа (viewBox,
// 100 единиц на персонажа); шкалы Tailwind для CSS-переменных нет, поэтому класс строится как
// arbitrary property [--mo-track-x:N]. Варианты не хардкодятся в компоненте — только здесь.
export function gazeClassFor(gaze: PoseOutput["gaze"]): string {
    return `[--mo-track-x:${gaze.x}][--mo-track-y:${gaze.y}]`;
}

export interface TutorVisualsInput {
    readonly pose: PoseOutput;
    readonly reducedMotion: boolean;
}

export interface TutorVisuals {
    readonly expression: Expression;
    readonly animate: Animate | false;
    readonly gazeClass: string;
    readonly scale: number;
    readonly breathing: boolean;
    readonly rings: PoseOutput["rings"] | "static";
    readonly oneShot: OneShot | null;
    /** Индикатор ожидания (три точки) — только на время запроса, пока реплики ещё нет. */
    readonly waiting: boolean;
}

export function resolveTutorVisuals({ pose, reducedMotion }: TutorVisualsInput): TutorVisuals {
    return {
        expression: EXPRESSION_BY_STATE[pose.state],
        animate: reducedMotion ? false : "always",
        gazeClass: gazeClassFor(pose.gaze),
        scale: pose.scale,
        breathing: pose.breathing && !reducedMotion,
        rings: reducedMotion ? "static" : pose.rings,
        oneShot: reducedMotion ? null : pose.oneShot,
        waiting: pose.state === "thinking" && !reducedMotion,
    };
}
