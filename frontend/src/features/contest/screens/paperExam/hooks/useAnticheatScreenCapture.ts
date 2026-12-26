import { useCaptureStream } from "./useCaptureStream";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getExamCaptureSessionId,
  setExamCaptureSessionId,
} from "@/shared/state/examCaptureSessionStore";
import {
  consumePrecheckScreenShareHandoff,
  consumeRuntimeScreenShareHandoff,
  setRuntimeScreenShareHandoff,
  peekPrecheckScreenShareHandoff,
  peekRuntimeScreenShareHandoff,
  clearPrecheckScreenShareHandoff,
  clearRuntimeScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import { getAnticheatPhase } from "@/features/contest/anticheat/orchestrator";
import { isStreamLive } from "@/features/contest/anticheat/mediaStreamHealth";

import type {
  CaptureStopReason,
  CaptureStopResult,
} from "@/features/contest/anticheat/captureLifecycle";
import {
  registerCaptureStopHandler,
  unregisterCaptureStopHandler,
} from "@/features/contest/anticheat/captureLifecycle";

interface Options {
  contestId: string;
  /** Controls use of the policy-enabled MediaRecorder source. */
  enabled?: boolean;
  /** Controls stream lifecycle monitoring. Stream stays alive and loss is detected
   *  as long as this is true, even if `enabled` is false (e.g. on dashboard). */
  monitorStream?: boolean;
  /** Keep screen-share alive across route unmount/remount within monitored flow. */
  preserveStreamOnUnmount?: boolean;
  expectInitialStream?: boolean;
  onScreenShareLost?: () => void;
}

export const useAnticheatScreenCapture = ({
  contestId,
  enabled = false,
  monitorStream = false,
  preserveStreamOnUnmount = false,
  expectInitialStream = false,
  onScreenShareLost,
}: Options) => {
  const [uploadSessionId] = useState(() => {
    // Reuse existing session ID if available (e.g. page reload during exam)
    const existing = getExamCaptureSessionId(contestId);
    if (existing) return existing;
    const newId = crypto.randomUUID().replace(/-/g, "").substring(0, 13);
    setExamCaptureSessionId(contestId, newId);
    return newId;
  });
  const { stream, streamActive, source } = useCaptureStream();
  const prevMonitorStreamRef = useRef(monitorStream);
  const initialStreamExpectationCheckedRef = useRef(false);
  const hasCaptureSessionRef = useRef(false);
  const onScreenShareLostRef = useRef(onScreenShareLost);

  useEffect(() => {
    onScreenShareLostRef.current = onScreenShareLost;
  }, [onScreenShareLost]);

  const handleDetectedScreenShareLoss = useCallback(() => {
    source.lost();
    onScreenShareLostRef.current?.();
  }, [source]);

  const attachLiveStream = useCallback((stream: MediaStream): MediaStream => {
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (source.read().stream === stream) {
        source.update(null);
        handleDetectedScreenShareLoss();
      }
    });
    source.update(stream);
    hasCaptureSessionRef.current = true;
    return stream;
  }, [handleDetectedScreenShareLoss, source]);

  const acquireStream = useCallback(async (): Promise<MediaStream | null> => {
    const existingStream = source.read().stream;
    if (existingStream && isStreamLive(existingStream)) {
      hasCaptureSessionRef.current = true;
      return existingStream;
    }
    source.stop();

    // Try to reuse the screen share stream from precheck or runtime reauth handoff.
    const handoff =
      consumePrecheckScreenShareHandoff() ??
      consumeRuntimeScreenShareHandoff();
    if (handoff && isStreamLive(handoff)) {
      return attachLiveStream(handoff);
    }

    // A stale handoff stream means sharing was interrupted before first capture.
    // Surface it as loss so runtime re-share flow can start immediately.
    if (handoff) {
      hasCaptureSessionRef.current = true;
      handleDetectedScreenShareLoss();
    }

    // No handoff available — stream died or was never shared.
    // Do NOT call getDisplayMedia() again to avoid repeated browser prompts.
    return null;
  }, [attachLiveStream, handleDetectedScreenShareLoss, source]);

  const resumeFromRuntimeHandoff = useCallback(async (): Promise<boolean> => {
    const handoff = consumeRuntimeScreenShareHandoff();
    if (!handoff || !isStreamLive(handoff)) return false;
    source.stop();
    attachLiveStream(handoff);
    return true;
  }, [attachLiveStream, source]);

  const forceStopCapture = useCallback(
    (reason: CaptureStopReason = "manual"): CaptureStopResult => {
      const hadPrecheckHandoff = !!peekPrecheckScreenShareHandoff();
      const hadRuntimeHandoff = !!peekRuntimeScreenShareHandoff();
      const hadActiveSession = source.read().streamActive || hasCaptureSessionRef.current;
      const hadStream = source.stop();

      const status: CaptureStopResult["status"] =
        hadPrecheckHandoff || hadRuntimeHandoff || hadStream || hadActiveSession
          ? "stopped"
          : "already_stopped";
      const result: CaptureStopResult = {
        reason,
        status,
        timestamp: new Date().toISOString(),
      };

      hasCaptureSessionRef.current = false;
      // Also stop any streams waiting in handoff slots.
      clearPrecheckScreenShareHandoff(true);
      clearRuntimeScreenShareHandoff(true);

      return result;
    },
    [source],
  );

  useEffect(() => {
    registerCaptureStopHandler(contestId, forceStopCapture);
    return () => {
      unregisterCaptureStopHandler(contestId, forceStopCapture);
    };
  }, [contestId, forceStopCapture]);

  // Stream lifecycle — stop only on true -> false transition.
  // This avoids killing precheck handoff stream during initial mount while
  // policy/config state is still hydrating.
  useEffect(() => {
    const wasMonitoring = prevMonitorStreamRef.current;
    if (wasMonitoring && !monitorStream && !preserveStreamOnUnmount) {
      forceStopCapture("monitor_disabled");
    }
    prevMonitorStreamRef.current = monitorStream;
  }, [forceStopCapture, monitorStream, preserveStreamOnUnmount]);

  // Last-resort cleanup for route transitions/unmount.
  useEffect(
    () => () => {
      const phase = getAnticheatPhase(contestId);
      const shouldPreserveStream =
        preserveStreamOnUnmount &&
        phase !== "TERMINATING" &&
        phase !== "TERMINAL";
      if (shouldPreserveStream) {
        const stream = source.read().stream;
        if (stream?.active) {
          source.update(null);
          hasCaptureSessionRef.current = true;
          setRuntimeScreenShareHandoff(stream);
          clearPrecheckScreenShareHandoff(true);
          return;
        }
      }
      forceStopCapture("unmount");
    },
    [contestId, forceStopCapture, preserveStreamOnUnmount, source],
  );

  // Lightweight stream health poll — detect loss even when capture interval is off.
  // The "ended" event is the primary detection, but this catches edge cases
  // (e.g. browser not firing "ended" reliably).
  useEffect(() => {
    if (!monitorStream) return;
    const healthCheck = setInterval(() => {
      const alive = isStreamLive(source.read().stream);
      const wasLive = source.read().streamActive;
      if (wasLive && !alive) {
        handleDetectedScreenShareLoss();
      }
    }, 2000);
    return () => clearInterval(healthCheck);
  }, [monitorStream, enabled, handleDetectedScreenShareLoss, source]);

  // Bootstrap stream attachment as soon as monitoring starts.
  // When expectInitialStream=true (precheck handoff path), a missing stream
  // should immediately enter re-share recovery flow instead of silently waiting.
  useEffect(() => {
    if (!monitorStream) {
      initialStreamExpectationCheckedRef.current = false;
      return;
    }
    if (initialStreamExpectationCheckedRef.current) return;
    initialStreamExpectationCheckedRef.current = true;

    let active = true;
    void (async () => {
      const stream = await acquireStream();
      if (!active) return;
      if (!stream && expectInitialStream && !source.read().streamActive) {
        hasCaptureSessionRef.current = true;
        handleDetectedScreenShareLoss();
      }
    })();

    return () => {
      active = false;
    };
  }, [acquireStream, expectInitialStream, handleDetectedScreenShareLoss, monitorStream, source]);

  return {
    uploadSessionId,
    forceStopCapture,
    resumeFromRuntimeHandoff,
    stream,
    /** Reactive flag — true when screen share stream is alive. */
    streamActive,
  };
};

export default useAnticheatScreenCapture;
