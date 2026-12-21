// @vitest-environment-options {"url":"http://127.0.0.1:4174/live.html"}
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { steps } from "./ticket";
import { useVoice, localMedia } from "./useVoice";
function setup() {
    const put = vi.fn();
    const pause = vi.fn();
    const audio = { play: vi.fn(async () => {}), pause } as unknown as HTMLAudioElement;
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    const recorder = {
        state: "recording",
        start: vi.fn(),
        stop: vi.fn(),
    } as unknown as MediaRecorder;
    const media = {
        ...localMedia,
        open: vi.fn(async () => stream),
        record: () => recorder,
        play: () => audio,
        transcript: vi.fn(async () => "demo"),
    };
    const hook = renderHook(
        (revision: number) => useVoice(true, steps[0].speech, revision, "sample", put, media),
        { initialProps: 1 }
    );
    return { ...hook, put, pause, audio, track, stream, recorder, media };
}
it("serializes audio and capture and drops stale permission", async () => {
    const h = setup();
    await waitFor(() => expect(h.result.current.phase).toBe("playing"));
    await act(() => h.result.current.start());
    expect(h.media.open).not.toHaveBeenCalled();
    act(() => h.result.current.stop());
    expect(h.pause).toHaveBeenCalled();
    let pending: Promise<void>;
    act(() => {
        pending = h.result.current.start();
        h.result.current.stop();
    });
    await act(() => pending);
    expect(h.track.stop).toHaveBeenCalled();
    expect(h.recorder.start).not.toHaveBeenCalled();
    h.unmount();
});
it("requires a nonempty recording and leaves submission to the user", async () => {
    const h = setup();
    await waitFor(() => expect(h.result.current.phase).toBe("playing"));
    act(() => {
        h.audio.onerror?.(new Event("error"));
    });
    expect(h.result.current.phase).toBe("audioError");
    await act(() => h.result.current.start());
    expect(h.result.current.phase).toBe("listening");
    act(() => h.result.current.finish());
    await act(async () => {
        h.recorder.onstop?.(new Event("stop"));
    });
    expect(h.put).not.toHaveBeenCalled();
    expect(h.result.current.phase).toBe("micError");
    await act(() => h.result.current.start());
    act(() => {
        h.recorder.ondataavailable?.({ data: new Blob(["synthetic"]) } as BlobEvent);
        h.result.current.finish();
    });
    await act(async () => {
        h.recorder.onstop?.(new Event("stop"));
    });
    expect(h.put).toHaveBeenCalledWith("demo");
    expect(h.track.stop).toHaveBeenCalled();
    h.unmount();
});

it.each(["NotAllowedError", "NotFoundError"])("returns to typed input on %s", async (code) => {
    const h = setup();
    await waitFor(() => expect(h.result.current.phase).toBe("playing"));
    act(() => h.result.current.stop());
    h.media.open.mockRejectedValueOnce(new DOMException("", code));
    await act(() => h.result.current.start());
    expect(h.result.current.phase).toBe("micError");
    expect(h.result.current.locked).toBe(false);
    expect(h.put).not.toHaveBeenCalled();
    h.unmount();
});
it("releases an active track and discards late data on cancel", async () => {
    const h = setup();
    await waitFor(() => expect(h.result.current.phase).toBe("playing"));
    act(() => h.result.current.stop());
    await act(() => h.result.current.start());
    act(() => h.result.current.stop());
    h.recorder.ondataavailable?.({ data: new Blob(["synthetic"]) } as BlobEvent);
    h.recorder.onstop?.(new Event("stop"));
    expect(h.track.stop).toHaveBeenCalled();
    expect(h.put).not.toHaveBeenCalled();
    h.unmount();
});
