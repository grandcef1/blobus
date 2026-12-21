import { useQueryClient } from "@tanstack/react-query";
import type { SettingsState } from "@/types/settings";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    ArrowUp,
    ChevronDown,
    History,
    X,
    Mic,
    Square,
    RotateCcw,
    Volume2,
    VolumeX,
    Languages,
    Lightbulb,
    Ellipsis,
    ArrowRight,
} from "lucide-react";
import { Identity } from "./Identity";
import { primaryTutorIds, getTutorIdentity } from "./profiles";
import { useVoice } from "./useVoice";
import { classify, steps, closing, ticket } from "./ticket";
import ru from "./ru.json";
import en from "./en.json";
import es from "./es.json";
import "./preview.css";

type Tutor = (typeof primaryTutorIds)[number];
type Help = "translate" | "explain" | "rephrase" | "scaffold";
type Locale = "ru" | "es" | "en";
type Fact =
    | "choice"
    | "repair"
    | "shown"
    | "model"
    | "transfer"
    | "short"
    | "ticketNoun"
    | "correct"
    | "timeChosen";
const paraphrases = [
    "Where are you going?",
    "What goes between like and go?",
    "Nine or ten?",
    "How would you ask to go to Bath?",
    "Your ticket is ready.",
];

function Timer() {
    const [elapsed, set] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => set((n) => n + 1), 1000);
        return () => clearInterval(timer);
    }, []);
    return <time>0:{String(elapsed).padStart(2, "0")}</time>;
}

export default function Preview() {
    const { i18n } = useTranslation();
    const lang = i18n.language.startsWith("es")
        ? "es"
        : i18n.language.startsWith("ru")
          ? "ru"
          : "en";
    const t = { ru, en, es }[lang];
    const [id, pick] = useState<Tutor>("miya");
    const [author, by] = useState<Tutor>(id);
    const [index, go] = useState(-1);
    const [revision, bump] = useState(0);
    const [draft, write] = useState("");

    const [locale, setLocale] = useState<Locale | undefined>(
        useQueryClient().getQueryData<SettingsState>(["settings"])?.preferences.explanationLocale
    );
    const x = { ru, en, es }[locale ?? lang];
    const [facts, observe] = useState<{ key: Fact; detail: string }[]>([]);
    const [result, resolve] = useState<"choice" | "repair" | "shown" | "model">();
    const [open, expand] = useState(false);
    const [misses, count] = useState(0);
    const [nine, setNine] = useState(false);
    const [attempt, tried] = useState(false);
    const [error, warn] = useState<"unknown" | "missing" | "retryGap" | "askCity" | "attempt">();
    const assisted = useRef(false);
    function insert(text: string) {
        assisted.current = true;
        write(text);
    }
    function note(key: Fact, detail = "") {
        observe((old) => [...old, { key, detail }]);
    }
    const [history, save] = useState<{ name: string; text: string }[]>([]);
    const [help, show] = useState<Help>();

    const notes = useRef<HTMLDialogElement>(null);
    const picker = useRef<HTMLDialogElement>(null);
    const more = useRef<HTMLDialogElement>(null);
    const floor = useRef<HTMLDivElement>(null);
    const root = useRef<HTMLDivElement>(null);
    const setup = index < 0,
        done = index >= 4,
        step = steps[index] ?? steps[4];

    const correction = index === 1;
    const pending = correction && !result;
    const speech =
        index === 5
            ? closing
            : result && correction
              ? "York it is."
              : index === 3 && nine
                ? step.speech.replace("Ten", "Nine")
                : index === 4 && (nine || facts[facts.length - 1]?.key !== "transfer")
                  ? "Your ticket to Bath is ready."
                  : step.speech;
    const sample = index === 3 && !attempt ? "Bath, please." : step.sample;
    const name = (key: Tutor) => t[key];
    const voice = useVoice(!setup, speech, revision, sample, insert);
    const playing = voice.phase === "playing";
    const board = help || correction;
    const hints = [x.destination, x.hint, x.timeHint, x.change];
    useEffect(() => {
        const viewport = window.visualViewport;
        const resize = () => {
            const height = viewport?.height ?? window.innerHeight;
            root.current?.style.setProperty("--screen", height + "px");
            if (height < 600 && floor.current) floor.current.scrollTop = floor.current.scrollHeight;
        };
        resize();
        viewport?.addEventListener("resize", resize);
        return () => viewport?.removeEventListener("resize", resize);
    }, []);
    useEffect(() => {
        const area = floor.current;
        if (area && board) area.scrollTop = area.scrollHeight;
    }, [board, open, result, error, help]);
    function advance(next: number, answer = "", message = steps[next]?.speech ?? closing) {
        voice.stop("ready");
        if (next < 0) {
            save([]);
            observe([]);
            setNine(false);
            count(0);
        } else
            save((old) => [
                ...old,
                ...(answer ? [{ name: t.you, text: answer }] : []),
                { name: name(id), text: message },
            ]);
        by(id);
        go(next);
        bump((n) => n + 1);
        write("");
        show(undefined);
        warn(undefined);
        resolve(undefined);
        expand(false);
        tried(false);
        assisted.current = false;
        floor.current?.scrollTo(0, 0);
    }
    function solve(key: NonNullable<typeof result>, answer = "") {
        if (!pending || voice.locked) return;
        voice.stop("ready");
        resolve(key);
        note(key, key === "model" ? "York" : "");
        expand(false);
        show(undefined);
        warn(undefined);
        write("");
        by(id);
        save((old) => [
            ...old,
            ...(answer ? [{ name: t.you, text: answer }] : []),
            { name: name(id), text: steps[1].sample },
        ]);
    }
    function miss(answer: string, fromField = false) {
        if (misses) solve("shown", answer);
        else {
            count(1);
            if (fromField) write("");
            warn("retryGap");
            show(undefined);
            save((old) => [...old, { name: t.you, text: answer }]);
        }
    }
    function submit() {
        if (!draft.trim() || voice.locked || done || setup || result) return;
        const answer = classify(draft);
        const aided = assisted.current;
        tried(true);
        show(undefined);
        if (index === 2 && (answer === "nine" || answer === "ten")) {
            const early = answer === "nine";
            setNine(early);
            note(aided ? "model" : "timeChosen", early ? "09:00" : "10:00");
            return advance(
                3,
                draft,
                early ? steps[3].speech.replace("Ten", "Nine") : steps[3].speech
            );
        }
        if (index === 0 && answer === "ticket") return warn("askCity");
        if (pending && /^(?:i would|i[’']d) like (?:for|at) go to york[.!]?$/iu.test(draft.trim()))
            return miss(draft, true);
        if (
            typeof answer !== "object" ||
            index === 2 ||
            answer.city !== (index === 3 ? "bath" : "york")
        )
            return warn("unknown");
        if (answer.kind === "missing") {
            if (index === 0) {
                if (aided) note("model", "York");
                return advance(1, draft);
            }
            if (pending) return miss(draft, true);
            return warn("missing");
        }
        if (pending) {
            if (answer.kind !== "verb") return warn("unknown");
            return solve(aided ? "model" : "repair", draft);
        }
        const key = aided
            ? "model"
            : answer.kind === "verb"
              ? index === 3
                  ? "transfer"
                  : "correct"
              : answer.kind;
        note(key, key === "short" || aided ? (index === 3 ? "Bath" : "York") : "");
        if (index === 0) return advance(2, draft);
        advance(
            4,
            draft,
            !nine && key === "transfer" ? steps[4].speech : "Your ticket to Bath is ready."
        );
    }
    function assist(key: Help) {
        more.current?.close();
        if (voice.capturing) return;
        if (pending && key === "scaffold") return solve("shown");
        if (key === "scaffold") {
            if (index === 3 && !attempt) return warn("attempt");
            assisted.current = true;
        }
        show(help === key ? undefined : key);
    }
    return (
        <div className="station" ref={root}>
            <div className="station-bar">
                <button
                    onClick={() => picker.current?.showModal()}
                    disabled={voice.capturing}
                    aria-label={t.tutor}
                >
                    <i style={{ background: getTutorIdentity(id, undefined, true)?.color }} />
                    {name(id)}
                    <ChevronDown size={15} />
                </button>
                <span>{setup ? "A2" : ticket}</span>
                <button
                    title={t.notes}
                    aria-label={t.notes}
                    onClick={() => notes.current?.showModal()}
                    disabled={voice.capturing}
                >
                    <History size={19} />
                </button>
                {!setup && !done && (
                    <button disabled={voice.capturing} onClick={() => advance(5)}>
                        {t.finish}
                    </button>
                )}
            </div>
            <div className="station-floor" ref={floor}>
                <div className="station-center">
                    <Identity
                        scripted
                        id={id}
                        name={name(id)}
                        state={
                            playing
                                ? "speaking"
                                : voice.capturing
                                  ? "listening"
                                  : done
                                    ? "finished"
                                    : board
                                      ? "explaining"
                                      : "waiting"
                        }
                    />
                    {setup ? (
                        <>
                            <h1>{t.headline}</h1>
                            <button className="station-topic" onClick={() => advance(0)}>
                                {ticket} · A2 <ArrowRight size={19} />
                            </button>
                            <p>{t.demoVoice}</p>
                        </>
                    ) : (
                        <>
                            {author !== id && <p>{name(author)}</p>}
                            <h1 lang="en" aria-live="polite">
                                {speech}
                            </h1>
                            <div className="station-tools">
                                <button
                                    title={t.againVoice}
                                    aria-label={t.againVoice}
                                    disabled={voice.locked || !voice.canPlay}
                                    onClick={voice.play}
                                >
                                    <RotateCcw />
                                </button>
                                <button
                                    title={voice.muted ? t.unmute : t.mute}
                                    aria-label={voice.muted ? t.unmute : t.mute}
                                    disabled={voice.capturing}
                                    onClick={voice.toggle}
                                >
                                    {voice.muted ? <VolumeX /> : <Volume2 />}
                                </button>
                                {!done && !(correction && result) && (
                                    <>
                                        <button
                                            aria-pressed={help === "translate"}
                                            onClick={() => assist("translate")}
                                        >
                                            <Languages />
                                            {t.translate}
                                        </button>
                                        <button
                                            aria-pressed={help === "explain"}
                                            onClick={() => assist("explain")}
                                        >
                                            <Lightbulb />
                                            {t.explain}
                                        </button>
                                        <button
                                            title={t.more}
                                            aria-label={t.more}
                                            onClick={() => more.current?.showModal()}
                                        >
                                            <Ellipsis />
                                        </button>
                                    </>
                                )}
                            </div>
                            {board && (
                                <section aria-live="polite" aria-atomic="true">
                                    {correction && (
                                        <>
                                            <div lang="en" className="gap-line">
                                                I'd like{" "}
                                                {result ? (
                                                    <strong>to</strong>
                                                ) : (
                                                    <button
                                                        lang={lang}
                                                        aria-label={t.gap}
                                                        aria-expanded={open}
                                                        disabled={voice.locked}
                                                        onClick={() => expand(!open)}
                                                    >
                                                        …
                                                    </button>
                                                )}{" "}
                                                go to York.
                                            </div>
                                            {open && (
                                                <div className="gap-options">
                                                    {["for", "to", "at"].map((word) => (
                                                        <button
                                                            lang="en"
                                                            key={word}
                                                            disabled={voice.locked}
                                                            onClick={(e) => {
                                                                if (e.detail >= 2 || voice.locked)
                                                                    return;
                                                                if (word === "to")
                                                                    solve("choice", word);
                                                                else miss(word);
                                                            }}
                                                        >
                                                            {word}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                            {result && (
                                                <div lang={locale ?? lang}>
                                                    <p>
                                                        {x[result]} {x.rule}
                                                    </p>
                                                    <details
                                                        onToggle={() => {
                                                            const area = floor.current;
                                                            if (area)
                                                                area.scrollTop = area.scrollHeight;
                                                        }}
                                                    >
                                                        <summary>{x.noun}</summary>
                                                        {x.nounRule}{" "}
                                                        <span lang="en">I'd like a ticket.</span>
                                                    </details>
                                                </div>
                                            )}
                                        </>
                                    )}
                                    {help && (
                                        <>
                                            <small>{t[help]}</small>
                                            <div>
                                                {help === "translate"
                                                    ? lang === "en"
                                                        ? speech
                                                        : nine && index === 3
                                                          ? step[lang]
                                                                .replace("десять", "девять")
                                                                .replace("diez", "nueve")
                                                          : step[lang]
                                                    : help === "explain"
                                                      ? hints[index]
                                                      : help === "rephrase"
                                                        ? paraphrases[index]
                                                        : index === 0
                                                          ? steps[1].sample
                                                          : step.sample}
                                            </div>
                                        </>
                                    )}
                                </section>
                            )}
                            {done && (
                                <section>
                                    <small>{index === 4 ? t.doneVoice : t.student}</small>
                                    {!facts.length && x.empty}
                                    {facts.map(({ key, detail }, i) => (
                                        <p key={i}>
                                            {x[key]}
                                            {detail && " · " + detail}
                                        </p>
                                    ))}
                                </section>
                            )}
                        </>
                    )}
                </div>
            </div>
            {!setup && (
                <div className="station-bottom">
                    {done ? (
                        <button className="station-topic" onClick={() => advance(-1)}>
                            {t.new}
                        </button>
                    ) : result ? (
                        <button className="station-topic" onClick={() => advance(2)}>
                            {t.resume}
                            <ArrowRight size={18} />
                        </button>
                    ) : (
                        <>
                            <div className="station-info" role="status">
                                {error
                                    ? x[error]
                                    : voice.phase === "micError" ||
                                        voice.phase === "audioError" ||
                                        voice.phase === "demoText"
                                      ? t[voice.phase]
                                      : t.noStt}
                                {!draft.trim() && !voice.capturing && (index !== 3 || attempt) && (
                                    <button
                                        disabled={playing}
                                        onClick={() => {
                                            voice.stop("demoText");
                                            warn(undefined);
                                            insert(step.sample);
                                        }}
                                    >
                                        {t.sample}
                                    </button>
                                )}
                            </div>
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    submit();
                                }}
                            >
                                {voice.capturing ? (
                                    <>
                                        <button
                                            type="button"
                                            aria-label={t.cancel}
                                            onClick={() => voice.stop()}
                                        >
                                            <X />
                                        </button>
                                        <span role="status">
                                            {t[voice.phase]}{" "}
                                            {voice.phase === "listening" && <Timer />}
                                        </span>
                                        {voice.phase === "listening" && (
                                            <button
                                                type="button"
                                                className="station-stop"
                                                aria-label={t.stopRecord}
                                                onClick={voice.finish}
                                            >
                                                <Square fill="currentColor" size={16} />
                                            </button>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        <textarea
                                            rows={1}
                                            maxLength={2000}
                                            aria-label={t.answer}
                                            placeholder={t.answer}
                                            value={draft}
                                            onChange={(e) => {
                                                write(e.target.value);
                                                warn(undefined);
                                                if (voice.phase === "demoText") voice.stop("ready");
                                            }}
                                            onKeyDown={(e) => {
                                                if (
                                                    e.key === "Enter" &&
                                                    !e.shiftKey &&
                                                    !e.nativeEvent.isComposing
                                                ) {
                                                    e.preventDefault();
                                                    if (!e.repeat) submit();
                                                }
                                            }}
                                        />
                                        {draft.trim() ? (
                                            <button
                                                key="send"
                                                disabled={playing}
                                                aria-label={t.send}
                                            >
                                                <ArrowUp />
                                            </button>
                                        ) : (
                                            <button
                                                key="mic"
                                                type="button"
                                                title={t.record}
                                                aria-label={t.record}
                                                disabled={playing}
                                                onClick={() => {
                                                    warn(undefined);
                                                    void voice.start();
                                                }}
                                            >
                                                <Mic />
                                            </button>
                                        )}
                                    </>
                                )}
                            </form>
                        </>
                    )}
                </div>
            )}
            <dialog ref={picker} aria-label={t.tutor}>
                <button aria-label={t.close} onClick={() => picker.current?.close()}>
                    <X />
                </button>
                {primaryTutorIds.map((key) => (
                    <button
                        key={key}
                        aria-pressed={key === id}
                        onClick={() => {
                            pick(key);
                            picker.current?.close();
                        }}
                    >
                        <i style={{ background: getTutorIdentity(key, undefined, true)?.color }} />
                        {name(key)}
                    </button>
                ))}
            </dialog>
            <dialog ref={notes} aria-label={t.notes}>
                <button aria-label={t.close} onClick={() => notes.current?.close()}>
                    <X />
                </button>
                <p>{t.demoVoice}</p>
                {history.map((item, k) => (
                    <p key={k}>
                        <b>{item.name}</b> · {item.text}
                    </p>
                ))}
            </dialog>
            <dialog ref={more} aria-label={t.more}>
                <button aria-label={t.close} onClick={() => more.current?.close()}>
                    <X />
                </button>
                <label>
                    {t.explanationLanguage}{" "}
                    <select
                        value={locale ?? lang}
                        onChange={(e) => setLocale(e.target.value as Locale)}
                    >
                        <option value="ru">Русский</option>
                        <option value="en">English</option>
                        <option value="es">Español</option>
                    </select>
                </label>
                <button onClick={() => assist("rephrase")}>{t.rephrase}</button>
                <button onClick={() => assist("scaffold")}>{t.scaffold}</button>
            </dialog>
        </div>
    );
}
