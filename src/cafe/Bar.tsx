import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUpRight, ChevronDown, Ellipsis, Globe, History, Plus, X } from "lucide-react";
import { Link } from "react-router-dom";
import { TutorGallery } from "../live/TutorGallery";
import { galleryCopy } from "../live/galleryCopy";
import type { Locale, Tutor } from "../../server/learning/v2/public";
import type { Labels } from "./copy";
import type { Entry } from "./useLesson";
import type { ExerciseResult } from "../../server/learning/v2/cafe-public";
import { ExerciseResults } from "./ExerciseResults";

interface BarProps {
    newSession: () => void;
    t: Labels;
    lang: Locale;
    change: (lang: Locale) => void;
    id: Tutor;
    pick: (id: Tutor) => void;
    history: Entry[];
    exerciseResults?: ExerciseResult[];
    notes: RefObject<HTMLDialogElement | null>;
    title?: string;
    starting: boolean;
    locked: boolean;
}

export function Bar({
    newSession,
    t,
    lang,
    change,
    id,
    pick,
    history,
    exerciseResults,
    notes,
    title,
    starting,
    locked,
}: BarProps) {
    const tutors = useRef<HTMLDialogElement>(null);
    const more = useRef<HTMLDialogElement>(null);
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
        setOpen(false);
        tutors.current?.close();
    };
    const tools = (mobile: boolean) => (
        <>
            <label className="station-language" title={t.language}>
                <Globe size={17} aria-hidden />
                {mobile && <span>{t.language}</span>}
                <select
                    id={mobile ? "mobile-locale" : "ui-locale"}
                    aria-label={t.language}
                    value={lang}
                    onChange={(event) => change(event.currentTarget.value as Locale)}
                >
                    <option value="ru">{mobile ? "Русский" : "RU"}</option>
                    <option value="en">{mobile ? "English" : "EN"}</option>
                    <option value="es">{mobile ? "Español" : "ES"}</option>
                </select>
                <ChevronDown size={14} aria-hidden />
            </label>
            <button
                type="button"
                id={mobile ? "mobile-restart" : "restart"}
                title={t.new}
                aria-label={t.new}
                disabled={starting}
                onClick={() => {
                    more.current?.close();
                    newSession();
                }}
            >
                <Plus size={19} aria-hidden /> <span>{t.new}</span>
            </button>
        </>
    );

    return (
        <header className="station-bar">
            <button
                type="button"
                id="tutors"
                aria-label={t.tutor + " · " + t[id]}
                aria-haspopup="dialog"
                disabled={locked}
                onClick={() => setOpen(true)}
            >
                <i aria-hidden />
                {t[id]} <ChevronDown size={15} aria-hidden />
            </button>
            {title && <div className="station-mode">{title}</div>}
            <div className="station-actions">
                <button
                    type="button"
                    id="history"
                    aria-label={t.notes}
                    title={t.notes}
                    disabled={!history.length && !exerciseResults?.length}
                    aria-haspopup="dialog"
                    onClick={() => notes.current?.showModal()}
                >
                    <History size={19} aria-hidden />
                    <span>{t.notes}</span>
                </button>
                <div className="station-wide-actions">{tools(false)}</div>
                <button
                    type="button"
                    className="station-icon station-more"
                    aria-haspopup="dialog"
                    aria-label={t.actions}
                    onClick={() => more.current?.showModal()}
                >
                    <Ellipsis size={21} aria-hidden />
                </button>
            </div>
            <dialog ref={more} className="lesson-dialog" aria-label={t.actions}>
                <div className="lesson-dialog-top">
                    <h2>{t.actions}</h2>
                    <button
                        type="button"
                        className="station-icon"
                        aria-label={t.close}
                        onClick={() => more.current?.close()}
                    >
                        <X size={20} />
                    </button>
                </div>
                <div className="station-mobile-actions">{tools(true)}</div>
            </dialog>
            {createPortal(
                <dialog
                    className="app-scene station-picker"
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
            <dialog
                className="lesson-dialog station-history"
                ref={notes}
                aria-labelledby="lesson-history"
            >
                <div className="lesson-dialog-top">
                    <h2 id="lesson-history">{t.notes}</h2>
                    <button
                        type="button"
                        className="station-icon"
                        aria-label={t.close}
                        onClick={() => notes.current?.close()}
                    >
                        <X size={20} />
                    </button>
                </div>
                <div className="station-log" tabIndex={0}>
                    <ExerciseResults entries={exerciseResults} t={t} />
                    {!history.length && <p>{t.emptyHistory}</p>}
                    {history.map((line, i) => (
                        <p key={i} data-speaker={line.author}>
                            <b>{t[line.author]}</b>
                            <span lang={line.language}>{line.text}</span>
                        </p>
                    ))}
                </div>
                <Link to="/app/sessions">
                    {t.lessonList}
                    <ArrowUpRight size={17} aria-hidden />
                </Link>
            </dialog>
        </header>
    );
}
