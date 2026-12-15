// ARCHITECT: последняя фраза ученика с подчёркнутыми ошибками. Источник — только серверный stage.annotation:
// текст не реконструируется на клиенте, спаны дают подчёркивание и цель фокуса разбора справа (§16.8).

import { UserRound } from "lucide-react";

import { motion } from "framer-motion";

import type { StageAnnotation } from "@/lib/lesson-stage/contract";

export interface StudentAnnotationProps {
    readonly annotation: StageAnnotation | null;
    /** Клик по подчёркиванию сообщает id разбора: страница прокручивает и фокусирует его справа. */
    readonly onFocusCorrection: (correctionId: string) => void;
    readonly reducedMotion: boolean;
}

/** Отрезок фразы: обычный текст (correctionId null) или подчёркнутый спан правки. */
interface Segment {
    readonly text: string;
    readonly correctionId: string | null;
}

// ARCHITECT: спаны сортируются по start и режут текст без потерь; перекрывающийся спан пропускается — его
// текст уже отдан соседним, поэтому фраза воспроизводится целиком и в исходном порядке.
function toSegments(annotation: StageAnnotation): Segment[] {
    const text = annotation.text;
    const spans = [...annotation.spans]
        .filter((span) => span.start >= 0 && span.start < span.end && span.end <= text.length)
        .sort((a, b) => a.start - b.start);
    const segments: Segment[] = [];
    let cursor = 0;

    for (const span of spans) {
        if (span.start < cursor) continue;
        if (span.start > cursor)
            segments.push({ text: text.slice(cursor, span.start), correctionId: null });
        segments.push({ text: text.slice(span.start, span.end), correctionId: span.correctionId });
        cursor = span.end;
    }

    if (cursor < text.length) segments.push({ text: text.slice(cursor), correctionId: null });

    return segments;
}

export function StudentAnnotation({
    annotation,
    onFocusCorrection,
    reducedMotion,
}: StudentAnnotationProps) {
    if (annotation === null) return null;

    return (
        <div className="flex max-h-32 items-start gap-3 overflow-y-auto text-sm text-[#f0f0f5]/70">
            <UserRound aria-hidden="true" className="mt-1 size-4 shrink-0" />
            <p className="min-w-0 whitespace-pre-wrap break-words leading-relaxed">
                {toSegments(annotation).map((segment, index) => {
                    if (segment.correctionId === null)
                        return <span key={index}>{segment.text}</span>;

                    const correctionId = segment.correctionId;

                    return (
                        <button
                            key={index}
                            type="button"
                            onClick={() => onFocusCorrection(correctionId)}
                            // ARCHITECT: py-2.5 нужен для 44 px у строчной кнопки.
                            className="relative inline-block align-baseline py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0f0f5]"
                        >
                            {segment.text}
                            <motion.span
                                aria-hidden="true"
                                className="absolute inset-x-0 bottom-2.5 h-px origin-left bg-[#f0f0f5]/40"
                                initial={reducedMotion ? false : { scaleX: 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
                            />
                        </button>
                    );
                })}
            </p>
        </div>
    );
}
