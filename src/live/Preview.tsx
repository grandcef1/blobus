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
import { steps, closing, ticket } from "./ticket";
import ru from "./ru.json";
import en from "./en.json";
import es from "./es.json";
import "./preview.css";

type Tutor = (typeof primaryTutorIds)[number];
type Help = "translate" | "explain" | "rephrase" | "scaffold";
const hints = [
    "Use I'd like to with a verb to make a polite request.",
    "I'd like to go to York. The second to marks the destination.",
    "Choose a departure time: nine or ten.",
    "Start with I'd like. Add a verb and the new city.",
    "I'd like to go to Bath.",
];
const feedback = [
    "",
    "",
    "You used to before go.",
    "You selected the ten o'clock train.",
    "You used would like to go to change the destination to Bath.",
];
const paraphrases = [
    "Where are you going?",
    "Can you say that again with ‘to’?",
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
    const [quote, setQuote] = useState("");
    const [history, save] = useState<{ name: string; text: string }[]>([]);
    const [help, show] = useState<Help>();
    const [error, warn] = useState(false);
    const input = useRef<HTMLTextAreaElement>(null);
    const notes = useRef<HTMLDialogElement>(null);
    const picker = useRef<HTMLDialogElement>(null);
    const more = useRef<HTMLDialogElement>(null);
    const floor = useRef<HTMLDivElement>(null);
    const root = useRef<HTMLDivElement>(null);
    const setup = index < 0,
        done = index >= 4,
        step = steps[index] ?? steps[4];
    const speech = index === 5 ? closing : step.speech;
    const name = (key: Tutor) => t[key];
    const voice = useVoice(!setup, speech, revision, step.sample, write);
    const playing = voice.phase === "playing";
    const correction = index === 1 && !!quote;
    const board = help || correction;
    useEffect(() => {
        const viewport = window.visualViewport;
        const resize = () =>
            root.current?.style.setProperty(
                "--screen",
                (viewport?.height ?? window.innerHeight) + "px"
            );
        resize();
        viewport?.addEventListener("resize", resize);
        return () => viewport?.removeEventListener("resize", resize);
    }, []);
    useEffect(() => {
        if (voice.phase === "demoText") input.current?.focus();
    }, [voice.phase]);
    function advance(next: number, answer = "") {
        voice.stop("ready");
        if (next < 0) save([]);
        else
            save((old) => [
                ...old,
                ...(answer ? [{ name: t.you, text: answer }] : []),
                ...(feedback[next] ? [{ name: name(id), text: feedback[next] }] : []),
                { name: name(id), text: steps[next]?.speech ?? closing },
            ]);
        by(id);
        go(next);
        bump((n) => n + 1);
        write("");
        show(undefined);
        warn(false);
        setQuote(next === 1 ? answer : "");
        floor.current?.scrollTo(0, 0);
    }
    function submit() {
        if (!draft.trim() || voice.locked || done || setup) return;
        const answer = draft
            .trim()
            .replace(/[.!]+$/u, "")
            .toLowerCase()
            .replace("’", "'")
            .replace("i would", "i'd");
        if (index < 2 && answer === "i'd like go to york") advance(1, draft);
        else if (index < 2 && answer === "i'd like to go to york") advance(2, draft);
        else if (index === 2 && /^(?:ten|10)(?:,? please)?$/u.test(answer)) advance(3, draft);
        else if (index === 3 && answer === "i'd like to go to bath") advance(4, draft);
        else {
            warn(true);
            show("scaffold");
        }
    }
    function assist(key: Help) {
        more.current?.close();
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
                            {feedback[index] && <p lang="en">{feedback[index]}</p>}
                            <h1 lang="en" aria-live="polite">
                                {speech}
                            </h1>
                            <div className="station-tools">
                                <button
                                    title={t.againVoice}
                                    aria-label={t.againVoice}
                                    disabled={voice.locked}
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
                                {!done && (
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
                                <section aria-live="polite">
                                    {correction && (
                                        <>
                                            <small>{t.original}</small>
                                            <div>{quote}</div>
                                            <small>{t.better}</small>
                                            <div>
                                                I'd like <strong>to</strong> go to York.
                                            </div>
                                            <p>
                                                Use <b>to</b> before the verb. {t.retry}
                                            </p>
                                        </>
                                    )}
                                    {help && (
                                        <>
                                            <small>{t[help]}</small>
                                            <div>
                                                {help === "translate"
                                                    ? lang === "en"
                                                        ? speech
                                                        : step[lang]
                                                    : help === "explain"
                                                      ? hints[index]
                                                      : help === "rephrase"
                                                        ? paraphrases[index]
                                                        : steps[index === 0 ? 1 : index].sample}
                                            </div>
                                        </>
                                    )}
                                </section>
                            )}
                            {done && (
                                <section>
                                    <small>{index === 4 ? t.doneVoice : t.student}</small>
                                    {t.voiceGoal}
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
                    ) : (
                        <>
                            <div className="station-info" role="status">
                                {voice.phase === "micError" ||
                                voice.phase === "audioError" ||
                                voice.phase === "demoText"
                                    ? t[voice.phase]
                                    : error
                                      ? t.retry
                                      : t.noStt}
                                {!draft.trim() && !voice.capturing && (
                                    <button
                                        disabled={playing}
                                        onClick={() => {
                                            voice.stop("demoText");
                                            write(step.sample);
                                            input.current?.focus();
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
                                            ref={input}
                                            rows={1}
                                            maxLength={2000}
                                            aria-label={t.answer}
                                            placeholder={t.answer}
                                            value={draft}
                                            onChange={(e) => {
                                                write(e.target.value);
                                                warn(false);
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
                                                onClick={() => void voice.start()}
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
                <button onClick={() => assist("rephrase")}>{t.rephrase}</button>
                <button onClick={() => assist("scaffold")}>{t.scaffold}</button>
            </dialog>
        </div>
    );
}
