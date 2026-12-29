import { createPortal } from "react-dom";
import { TutorGallery } from "../live/TutorGallery";
import { galleryCopy } from "../live/galleryCopy";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe, History, RotateCcw, X } from "lucide-react";
import { getTutorIdentity } from "../live/profiles";
import type { Locale, Tutor } from "../../server/learning/v2/public";
import type { Labels } from "./copy";
import type { Entry } from "./useLesson";

interface BarProps {
    level?: string;
    newSession: () => void;
    t: Labels;
    lang: Locale;
    change: (lang: Locale) => void;
    id: Tutor;
    pick: (id: Tutor) => void;
    history: Entry[];
    starting: boolean;
    locked: boolean;
}

export function Bar({
    level = "A2",
    newSession,
    t,
    lang,
    change,
    id,
    pick,
    history,
    starting,
    locked,
}: BarProps) {
    const tutors = useRef<HTMLDialogElement>(null);
    const [open, setOpen] = useState(
        () => new URLSearchParams(location.search).get("pick") === "1"
    );
    useEffect(() => {
        if (!open || locked) return;
        const dialog = tutors.current;
        if (!dialog?.open) dialog?.showModal();
        dialog
            ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
            ?.focus({ preventScroll: true });
    }, [open, locked]);
    const closePicker = () => {
        // The native close event is queued. Clear the flag before choosing a tutor
        // changes the lesson's busy state and re-runs the opening effect.
        setOpen(false);
        tutors.current?.close();
    };
    const notes = useRef<HTMLDialogElement>(null);
    const restartTitle = { ru: "Новая сессия", en: "New session", es: "Nueva sesión" }[lang];
    return (
        <header className="station-bar">
            <button
                id="tutors"
                aria-label={t.tutor}
                aria-haspopup="dialog"
                disabled={locked}
                onClick={() => setOpen(true)}
            >
                <i style={{ background: getTutorIdentity(id, undefined, true)?.color }} />
                {t[id]} <ChevronDown size={15} />
            </button>
            <span>
                {t.topic} · {level}
            </span>
            <label title={t.language}>
                <Globe size={16} aria-hidden />
                <select
                    id="ui-locale"
                    aria-label={t.language}
                    value={lang}
                    onChange={(e) => change(e.target.value as Locale)}
                >
                    <option value="ru">RU</option>
                    <option value="en">EN</option>
                    <option value="es">ES</option>
                </select>
            </label>
            <button
                id="history"
                aria-label={t.notes}
                title={t.notes}
                aria-haspopup="dialog"
                onClick={() => notes.current?.showModal()}
            >
                <History size={19} />
            </button>
            <button
                id="restart"
                title={restartTitle}
                aria-label={restartTitle}
                disabled={starting}
                onClick={(event) => {
                    if (event.detail < 2) newSession();
                }}
            >
                <RotateCcw size={18} />
                <b>{restartTitle}</b>
            </button>
            {createPortal(
                <dialog
                    className="station-picker"
                    ref={tutors}
                    aria-label={t.tutor}
                    onClose={() => {
                        if (!tutors.current?.open) setOpen(false);
                    }}
                >
                    {open && (
                        <TutorGallery
                            initial={id}
                            language={lang}
                            action={galleryCopy[lang].choose}
                            cancel={t.close}
                            onCancel={closePicker}
                            onChoose={(next) => {
                                closePicker();
                                if (next !== id) pick(next);
                            }}
                        />
                    )}
                </dialog>,
                document.body
            )}
            <dialog ref={notes} aria-label={t.notes}>
                <button aria-label={t.close} onClick={() => notes.current?.close()}>
                    <X size={18} />
                </button>
                {history.map((line, i) => (
                    <p key={i}>
                        <b>{t[line.author]}</b> · <span lang={line.language}>{line.text}</span>
                    </p>
                ))}
            </dialog>
        </header>
    );
}
