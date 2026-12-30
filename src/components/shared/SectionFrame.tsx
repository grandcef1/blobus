import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CHROME_SURFACE } from "@/lib/chrome";
import { CHROME_PANEL_RADIUS, CHROME_SECTION_FRAME } from "./chromeSurface";

interface SectionFrameProps {
    children: ReactNode;
}

/** Edge overlays belong to the viewport, while only its inner content scrolls. */
export function SectionFrame({ children }: SectionFrameProps) {
    const viewport = useRef<HTMLDivElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const [edges, setEdges] = useState({ top: false, bottom: false });

    useLayoutEffect(() => {
        const node = viewport.current;
        const body = content.current;
        if (!node || !body) return;
        const measure = () => {
            const top = node.scrollTop > 1;
            const bottom = node.scrollHeight - node.clientHeight - node.scrollTop > 1;
            setEdges((current) =>
                current.top === top && current.bottom === bottom ? current : { top, bottom }
            );
        };
        measure();
        node.addEventListener("scroll", measure, { passive: true });
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        observer.observe(body);
        return () => {
            node.removeEventListener("scroll", measure);
            observer.disconnect();
        };
    }, []);

    return (
        <div
            className={cn("scene-frame", CHROME_SECTION_FRAME, CHROME_SURFACE, CHROME_PANEL_RADIUS)}
        >
            <div
                ref={viewport}
                data-scene-scroll
                className="h-full overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                <div ref={content} className="scene-frame-body px-4 py-4 md:px-6 md:py-6">
                    {children}
                </div>
            </div>
            <div
                aria-hidden="true"
                className="section-scroll-edge section-scroll-edge-top"
                data-visible={edges.top}
            />
            <div
                aria-hidden="true"
                className="section-scroll-edge section-scroll-edge-bottom"
                data-visible={edges.bottom}
            />
        </div>
    );
}
