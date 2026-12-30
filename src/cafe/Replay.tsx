import { useEffect, useSyncExternalStore } from "react";
import { Square, Volume2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth";
import { fetchSettings } from "@/api/settings";
import {
    getPlayingId,
    playBrowserSpeech,
    stopPlayback,
    subscribePlayback,
} from "@/lib/speechPlayback";
import type { Tutor } from "../../server/learning/v2/public";
import type { Labels } from "./copy";

const voices: Record<Tutor, string> = {
    kai: "en-GB-male",
    oscar: "en-US-male",
    miya: "en-US-female",
    nova: "en-US-female",
    luna: "en-GB-female",
    alex: "en-US-male",
    zoe: "en-GB-female",
};
function voiceAvailable() {
    return (
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        "SpeechSynthesisUtterance" in window &&
        window.speechSynthesis.getVoices().some((voice) => /^en(?:-|$)/i.test(voice.lang))
    );
}
function onVoiceChange(update: () => void) {
    window.speechSynthesis?.addEventListener?.("voiceschanged", update);
    return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", update);
}

interface Props {
    id: string;
    t: Labels;
    text: string;
    tutor: Tutor;
    busy: boolean;
}
export function Replay({ id, t, text, tutor, busy }: Props) {
    const available = useSyncExternalStore(onVoiceChange, voiceAvailable, () => false);
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const { data } = useQuery({
        queryKey: ["settings", userId],
        queryFn: fetchSettings,
        enabled: available,
    });
    const playing = useSyncExternalStore(subscribePlayback, getPlayingId, () => null) === id;
    useEffect(
        () => () => {
            if (getPlayingId() === id) stopPlayback();
        },
        [id, text]
    );
    if (!available || !data?.preferences.voiceEnabled || !/[a-z]/i.test(text)) return null;
    const Icon = playing ? Square : Volume2;
    const label = playing ? t.stop : t.listen;
    return (
        <button
            type="button"
            className="station-icon"
            aria-label={label}
            title={label}
            disabled={!playing && busy}
            onClick={() => {
                if (playing) stopPlayback();
                else playBrowserSpeech(id, text, voices[tutor]);
            }}
        >
            <Icon size={18} aria-hidden />
        </button>
    );
}
