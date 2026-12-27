import { useCallback, useEffect, useRef } from "react";
import { useInterruption } from "./useInterruption";
import type { IntegritySignalEmitter } from "@/features/contest/anticheat/integrity/IntegrityRuntimeContext";

type CaptureMonitoringConfig = {
  source: "screen_share" | "webcam";
  enabled: boolean;
  examSubmitted: boolean;
  moduleRole: string;
  emitter: IntegritySignalEmitter;
  monitoringDisabled?: boolean;
  streamActive?: boolean;
};

/** Capture sensors report observations; only the Worker determines penalties. */
export function useCaptureMonitoring({
  source, enabled, examSubmitted, moduleRole, emitter,
  monitoringDisabled = false, streamActive = false,
}: CaptureMonitoringConfig) {
  const monitoringOff = source === "screen_share" ? monitoringDisabled : !enabled;
  const active = !examSubmitted && !monitoringOff;
  const recovered = source === "webcam" && streamActive;
  const [interrupted, setInterrupted] = useInterruption(active && !recovered);
  const awaitingRecovery = useRef(false);
  const latest = useRef({ emitter, moduleRole });
  useEffect(() => { latest.current = { emitter, moduleRole }; }, [emitter, moduleRole]);

  const emit = useCallback((phase: "interrupted" | "restored", reason: string) => {
    void latest.current.emitter.emit({
      eventType: `${source}_${phase}`,
      clientOccurredAtMs: Date.now(),
      payload: { reason, module: source, module_role: latest.current.moduleRole },
    });
  }, [source]);
  const onStreamLost = useCallback(() => {
    if (!enabled || examSubmitted) return;
    awaitingRecovery.current = true;
    setInterrupted(true);
    emit("interrupted", "stream_ended");
  }, [emit, enabled, examSubmitted, setInterrupted]);
  const onStreamRestored = useCallback((reason?: "user_reauthorized" | "stream_recovered") => {
    awaitingRecovery.current = false;
    setInterrupted(false);
    emit("restored", reason ?? (source === "screen_share" ? "user_reshared" : "stream_recovered"));
  }, [emit, source, setInterrupted]);

  // Only a live webcam recovers automatically. Screen sharing needs user action.
  useEffect(() => {
    if (!active) awaitingRecovery.current = false;
    if (recovered && awaitingRecovery.current) {
      awaitingRecovery.current = false;
      emit("restored", "stream_recovered");
    }
  }, [active, recovered, emit]);

  return { interrupted, onStreamLost, onStreamRestored };
}
