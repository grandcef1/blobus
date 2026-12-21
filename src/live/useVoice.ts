import { useEffectEvent, useEffect, useRef, useState, useCallback } from "react";
import { closing, stepFor, steps } from "./ticket";
export const localMedia = {
    play: (index: number) => new Audio("/ticket-" + index + ".wav"),
    open: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    record: (stream: MediaStream) => new MediaRecorder(stream),
    transcript: (sample: string) => Promise.resolve(sample),
};
type Phase =
    | "ready"
    | "playing"
    | "opening"
    | "listening"
    | "processing"
    | "paused"
    | "micError"
    | "audioError"
    | "demoText";
export function useVoice(
    active: boolean,
    speech: string,
    revision: number,
    sample: string,
    put: (text: string) => void,
    media = localMedia
) {
    const [phase, set] = useState<Phase>("ready");
    const [muted, mute] = useState(false);
    const endCapture = useRef<(() => void) | null>(null);
    const job = useRef<AbortController | null>(null);

    const stop = useCallback((next: Phase = "paused") => {
        endCapture.current = null;
        job.current?.abort();
        job.current = null;
        set(next);
    }, []);
    const index = speech === closing ? steps.length : stepFor(speech);
    const play = useCallback(() => {
        stop("playing");
        const task = new AbortController();
        job.current = task;
        const fail = () => {
            if (!task.signal.aborted) stop("audioError");
        };
        try {
            if (index < 0) return fail();
            const audio = media.play(index);
            const timeout = setTimeout(fail, 30000);
            audio.onended = () => {
                if (!task.signal.aborted) stop("ready");
            };
            audio.onerror = fail;
            task.signal.onabort = () => {
                clearTimeout(timeout);
                audio.onerror = audio.onended = null;
                audio.pause();
            };
            void audio.play().catch(fail);
        } catch {
            fail();
        }
    }, [media, index, stop]);
    useEffect(() => {
        if (!active) return;
        const pause = () => stop();
        const hide = () => {
            if (document.hidden) pause();
        };
        document.addEventListener("visibilitychange", hide);
        window.addEventListener("pagehide", pause);
        return () => {
            document.removeEventListener("visibilitychange", hide);
            window.removeEventListener("pagehide", pause);
            stop("ready");
        };
    }, [active, stop]);
    const autoplay = useEffectEvent(() => {
        if (index >= 0 && index !== 1 && !muted && !document.hidden) play();
        else stop("ready");
    });
    useEffect(() => {
        if (!active) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (!cancelled) autoplay();
        });
        return () => {
            cancelled = true;
        };
    }, [active, index, revision]);
    async function start() {
        if (
            !active ||
            job.current ||
            !sample ||
            (!window.isSecureContext && location.hostname !== "127.0.0.1")
        )
            return;
        const task = new AbortController();
        job.current = task;
        set("opening");
        const fail = () => {
            if (!task.signal.aborted) stop("micError");
        };
        try {
            const stream = await media.open();
            const release = () => stream.getTracks().forEach((t) => t.stop());
            if (task.signal.aborted) return release();
            task.signal.onabort = release;
            const rec = media.record(stream);
            let ended = false,
                hasData = false;
            rec.ondataavailable = (e) => {
                if (e.data.size) hasData = true;
            };
            rec.onerror = fail;
            stream.getTracks().forEach((t) => (t.onended = fail));
            const timer = setTimeout(fail, 60000);
            task.signal.onabort = () => {
                clearTimeout(timer);
                try {
                    if (rec.state !== "inactive") rec.stop();
                } finally {
                    release();
                }
            };
            rec.onstop = async () => {
                if (task.signal.aborted) return;
                release();
                if (!ended || !hasData) return fail();
                try {
                    const text = await media.transcript(sample);
                    if (task.signal.aborted) return;
                    if (!text.trim()) return fail();
                    put(text);
                    stop("demoText");
                } catch {
                    fail();
                }
            };
            rec.start();
            set("listening");
            endCapture.current = () => {
                endCapture.current = null;
                ended = true;
                set("processing");
                try {
                    rec.stop();
                    release();
                } catch {
                    fail();
                }
            };
        } catch {
            fail();
        }
    }
    const capturing = ["listening", "processing", "opening"].includes(phase);
    return {
        phase,
        muted,
        canPlay: index >= 0 && index !== 1,
        play,
        start,
        stop,
        capturing,
        locked: capturing || phase === "playing",
        finish: () => endCapture.current?.(),
        toggle: () => {
            if (!muted) stop();
            mute(!muted);
        },
    };
}
