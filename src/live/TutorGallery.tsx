import {
    useEffect,
    useEffectEvent,
    useRef,
    useState,
    type CSSProperties,
    type KeyboardEvent,
} from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { Blobatar } from "@blobatar/react";
import { Identity } from "./Identity";
import {
    getTutorIdentity,
    primaryTutor,
    primaryTutorIds,
    preview,
    type PrimaryTutorId,
} from "./profiles";
import { galleryCopy, galleryLocale } from "./galleryCopy";
import "./tutorGallery.css";

type Props = {
    language?: string;
    initial?: string | null;

    onChange?: (id: PrimaryTutorId) => void;
    onChoose?: (id: PrimaryTutorId) => void;
    action?: string;
    cancel?: string;
    onCancel?: () => void;
    disabledId?: string;
    recommended?: readonly string[];
    busy?: boolean;
};

const portraits = primaryTutorIds.map((id) => getTutorIdentity(id, undefined, true)!);
const count = primaryTutorIds.length;

export function TutorGallery({
    language,
    initial,

    onChange,
    onChoose,
    action,
    cancel,
    onCancel,
    disabledId,
    recommended,
    busy,
}: Props) {
    const [selected, setSelected] = useState(() => primaryTutor(initial));
    const [direction, setDirection] = useState(0);
    const id = selected;
    const index = primaryTutorIds.indexOf(id);
    const t = galleryCopy[galleryLocale(language)];
    const [name, traits, style, story] = t.tutors[id];
    const radios = useRef<(HTMLButtonElement | null)[]>([]);
    const swipe = useRef<{ x: number; y: number } | null>(null);
    const select = (step: number, focus = false) => {
        if (busy) return;
        const next = (index + step + count) % count;
        if (next === index) return;
        setDirection(Math.sign(step));
        setSelected(primaryTutorIds[next]);
        onChange?.(primaryTutorIds[next]);
        if (focus) radios.current[next]?.focus({ preventScroll: true });
    };
    // Arrow keys work on entry before the learner tabs into the gallery.
    const root = useRef<HTMLElement>(null);
    const pageKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
        if (
            event.defaultPrevented ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
            (event.target !== document.body && event.target !== document.getElementById("main"))
        )
            return;
        const bounds = root.current?.getBoundingClientRect();
        if (!bounds || bounds.top > innerHeight / 2 || bounds.bottom < innerHeight / 2) return;
        event.preventDefault();
        select(event.key === "ArrowRight" ? 1 : -1);
    });
    useEffect(() => {
        const handle = (event: globalThis.KeyboardEvent) => pageKey(event);
        document.addEventListener("keydown", handle);
        return () => document.removeEventListener("keydown", handle);
    }, []);
    const keys = (event: KeyboardEvent) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const radio = (event.target as Element).getAttribute("role") === "radio";
        const step =
            event.key === "ArrowRight" || (radio && event.key === "ArrowDown")
                ? 1
                : event.key === "ArrowLeft" || (radio && event.key === "ArrowUp")
                  ? -1
                  : radio && event.key === "Home"
                    ? -index
                    : radio && event.key === "End"
                      ? count - 1 - index
                      : null;
        if (step === null) return;
        event.preventDefault();
        event.stopPropagation();
        select(step, radio);
    };
    return (
        <section
            className="tutor-gallery"
            ref={root}
            data-selected={id}
            aria-label={t.group}
            onKeyDown={keys}
            style={
                { "--mentor": preview[id][0], "--shift": direction * 18 + "px" } as CSSProperties
            }
            onTouchStart={(event) => {
                const touch = event.touches[0];
                swipe.current =
                    event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
            }}
            onTouchCancel={() => {
                swipe.current = null;
            }}
            onTouchEnd={(event) => {
                const start = swipe.current;
                swipe.current = null;
                if (!start) return;
                const end = event.changedTouches[0];
                const dx = end.clientX - start.x;
                if (Math.abs(dx) >= 38 && Math.abs(dx) > 1.5 * Math.abs(end.clientY - start.y))
                    select(dx < 0 ? 1 : -1);
            }}
        >
            <div className="tg-layout">
                <div className="tg-stage">
                    <div className="tg-portrait">
                        <Identity
                            scripted
                            id={id}
                            state="waiting"
                            name={name}
                            direction={direction}
                        />
                        <button
                            type="button"
                            className="tg-arrow"
                            aria-label={t.previous}
                            disabled={busy}
                            onClick={() => select(-1)}
                        >
                            <ChevronLeft aria-hidden />
                        </button>
                        <button
                            type="button"
                            className="tg-arrow"
                            aria-label={t.next}
                            disabled={busy}
                            onClick={() => select(1)}
                        >
                            <ChevronRight aria-hidden />
                        </button>
                    </div>
                    <div role="radiogroup" aria-label={t.group} className="tg-roster">
                        {portraits.map((portrait, i) => (
                            <button
                                key={portrait.id}
                                type="button"
                                role="radio"
                                data-tutor={portrait.id}
                                ref={(element) => {
                                    radios.current[i] = element;
                                }}
                                style={{ "--swatch": portrait.color } as CSSProperties}
                                aria-label={t.tutors[primaryTutorIds[i]][0]}
                                aria-checked={i === index}
                                tabIndex={i === index ? 0 : -1}
                                disabled={busy}
                                onClick={() => select(i - index)}
                            >
                                <Blobatar
                                    name={portrait.name}
                                    traits={portrait.avatarTraits}
                                    palette={portrait.colors}
                                    background={false}
                                    aria-hidden
                                />
                            </button>
                        ))}
                    </div>
                </div>
                <div className="tg-bio">
                    <div className="tg-counter">
                        <span>
                            0{index + 1} <span>/ 0{count}</span>
                        </span>
                        <i />
                        {recommended?.includes(id) && <span>{t.recommended}</span>}
                    </div>
                    <div aria-live="polite" aria-atomic="true" className="tg-info">
                        <div className="tg-slide" key={id}>
                            <h2>{name}</h2>
                            <p className="tg-traits">{traits}</p>
                            <p className="tg-style">{style}</p>
                            <h3>
                                <BookOpen size={16} aria-hidden />
                                {t.story}
                            </h3>
                            <p className="tg-story">{story}</p>
                        </div>
                    </div>
                    <div className="tg-actions">
                        {onCancel && (
                            <button
                                className="tg-cancel"
                                type="button"
                                disabled={busy}
                                onClick={onCancel}
                            >
                                <ArrowLeft size={17} aria-hidden />
                                {cancel}
                            </button>
                        )}
                        <button
                            type="button"
                            className="tg-choose"
                            disabled={busy || disabledId === id}
                            onClick={() =>
                                onChoose
                                    ? onChoose(id)
                                    : window.location.assign("/session/new?tutor=" + id)
                            }
                        >
                            {action ?? t.start}
                            <ArrowRight size={19} aria-hidden />
                        </button>
                    </div>
                </div>
            </div>
        </section>
    );
}
