import { useState, useSyncExternalStore } from "react";

// Media callbacks and stop handlers need the latest stream before React renders.
// Keep the stream and its health together, including a lost track awaiting cleanup.
function createCaptureSource() {
  let snapshot: { stream: MediaStream | null; streamActive: boolean } = { stream: null, streamActive: false };
  const listeners = new Set<() => void>();
  const update = (stream: MediaStream | null, streamActive = !!stream) => {
    if (snapshot.stream === stream && snapshot.streamActive === streamActive) return;
    snapshot = { stream, streamActive };
    listeners.forEach(listener => listener());
  };
  return {
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update,
    lost: () => update(snapshot.stream, false),
    stop() {
      const { stream } = snapshot;
      update(null);
      stream?.getTracks().forEach(track => track.stop());
      return !!stream;
    },
  };
}

export function useCaptureStream() {
  const [source] = useState(createCaptureSource);
  const { stream, streamActive } = useSyncExternalStore(source.subscribe, source.read);
  return { source, stream, streamActive };
}
