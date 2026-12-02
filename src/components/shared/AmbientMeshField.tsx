// ARCHITECT: тяжёлая часть фона вынесена в отдельный модуль: AmbientBackground
// подтягивает её динамическим импортом, поэтому GLSL и WebGL-обвязка не попадают
// в основной бандл.
// ARCHITECT: меш усредняет цвета с весом 1/dist^3.5. Позиции пятен за полный цикл
// проходят весь uv-квадрат, поэтому в среднем поле выходит равномерным (проверено
// покадровой выборкой: центроид ровно 50%/50%). Значит, устойчивую асимметричную
// композицию меш дать не может — её держит статический слой AmbientBackground, а меш
// работает поверх как медленная органическая модуляция. Отсюда alpha < 1: он должен
// пропускать композицию через себя, а не перекрывать её.
// ARCHITECT: тона — производные палитры проекта, приглушены под чёрный фон лендинга: #1e1e20,
// #161618, #0d0d0d. Цвета затемнены, а alpha снижена 0.42 -> 0.25: фон читается почти чёрным,
// меш остаётся только как едва заметная органическая модуляция.

import { lazy, Suspense } from "react";

// ARCHITECT: WebGL-шейдеры не должны блокировать первый кадр; фон появляется после гидрации.
const MeshGradient = lazy(() =>
    import("@paper-design/shaders-react").then((m) => ({ default: m.MeshGradient }))
);

interface AmbientMeshFieldProps {
    /** Потолок физических пикселей — держит DPR в бюджете слоя. */
    maxPixelCount: number;
    /** Масштаб рендера, совпадает с бюджетным DPR (1.5 десктоп, 1.25 мобильный). */
    minPixelRatio: number;
    /** Множитель скорости дрейфа; полный цикл пятна на 0.5 — от 21 до 42 секунд. */
    speed: number;
}

// ARCHITECT: стабильный модульный массив — memo-компаратор MeshGradient сравнивает
// цвета поэлементно, но новый литерал каждый рендер лишал бы мемо смысла.
const MESH_COLORS: string[] = ["#1e1e2040", "#16161840", "#0d0d0d40"];

export function AmbientMeshField({ maxPixelCount, minPixelRatio, speed }: AmbientMeshFieldProps) {
    return (
        <Suspense fallback={null}>
            <MeshGradient
                className="absolute inset-0 h-full w-full"
                colors={MESH_COLORS}
                speed={speed}
                fit="contain"
                scale={1.15}
                rotation={-10}
                offsetX={-0.17}
                offsetY={-0.08}
                distortion={0.85}
                swirl={0.22}
                grainMixer={0.15}
                grainOverlay={0.06}
                minPixelRatio={minPixelRatio}
                maxPixelCount={maxPixelCount}
            />
        </Suspense>
    );
}
