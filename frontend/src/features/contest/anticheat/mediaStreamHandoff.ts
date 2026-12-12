/** Keeps one captured stream alive while its next consumer mounts. */
function createHandoff(ttlMs: number) {
  let stream: MediaStream | null = null;
  let expiresAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let keeper: HTMLVideoElement | null = null;

  const clear = (stopTracks = true): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (keeper) {
      try {
        keeper.pause();
      } catch {
        // Media playback is best effort.
      }
      keeper.srcObject = null;
    }
    if (stopTracks && stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Continue releasing the other tracks.
        }
      }
    }
    stream = null;
    expiresAt = 0;
  };

  const set = (next: MediaStream): void => {
    clear();
    stream = next;
    expiresAt = Date.now() + ttlMs;
    if (typeof document !== "undefined") {
      if (!keeper) {
        keeper = document.createElement("video");
        keeper.autoplay = true;
        keeper.muted = true;
        keeper.playsInline = true;
      }
      try {
        keeper.srcObject = next;
        void keeper.play()?.catch(() => {});
      } catch {
        // Capture still works when the keep-alive player is unavailable.
      }
    }
    timer = setTimeout(clear, ttlMs);
  };

  const peek = (): MediaStream | null => {
    if (stream && Date.now() > expiresAt) clear();
    return stream;
  };

  const consume = (): MediaStream | null => {
    const current = peek();
    if (current) clear(false);
    return current;
  };

  return { clear, set, peek, consume };
}

export function createExamMediaHandoffs() {
  return {
    precheck: createHandoff(5 * 60_000),
    runtime: createHandoff(2 * 60_000),
  };
}
