import { useCaptureStream } from "./useCaptureStream";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getExamCaptureSessionId,
  setExamCaptureSessionId,
} from "@/shared/state/examCaptureSessionStore";
import { getAnticheatPhase } from "@/features/contest/anticheat/orchestrator";
import {
  clearPrecheckWebcamHandoff,
  clearRuntimeWebcamHandoff,
  consumePrecheckWebcamHandoff,
  consumeRuntimeWebcamHandoff,
  setRuntimeWebcamHandoff,
} from "@/features/contest/anticheat/webcamHandoffStore";
import {
  requestUserMediaVideo,
  supportsUserMediaApi,
} from "@/features/contest/anticheat/mediaApi";
import {
  getPrimaryVideoTrack,
  isStreamHealthy,
} from "@/features/contest/anticheat/mediaStreamHealth";

interface Options {
  contestId: string;
  enabled?: boolean;
  monitorStream?: boolean;
  preserveStreamOnUnmount?: boolean;
  expectInitialStream?: boolean;
  autoAcquireOnStart?: boolean;
  onWebcamLost?: () => void;
}

export const useAnticheatWebcamCapture = ({
  contestId,
  enabled = false,
  monitorStream = false,
  preserveStreamOnUnmount = false,
  expectInitialStream = false,
  autoAcquireOnStart = false,
  onWebcamLost,
}: Options) => {
  const [uploadSessionId] = useState(() => {
    const existing = getExamCaptureSessionId(contestId);
    if (existing) return existing;
    const created = crypto.randomUUID().replace(/-/g, "").substring(0, 13);
    setExamCaptureSessionId(contestId, created);
    return created;
  });
  const { stream, streamActive, source } = useCaptureStream();
  const initialExpectationCheckedRef = useRef(false);
  const prevMonitorRef = useRef(monitorStream);
  const onWebcamLostRef = useRef(onWebcamLost);

  useEffect(() => {
    onWebcamLostRef.current = onWebcamLost;
  }, [onWebcamLost]);

  const handleDetectedWebcamLoss = useCallback(() => {
    source.lost();
    onWebcamLostRef.current?.();
  }, [source]);

  const acceptOrRejectStream = useCallback((stream: MediaStream): MediaStream | null => {
    const track = getPrimaryVideoTrack(stream);
    track?.addEventListener("ended", () => {
      if (source.read().stream === stream) {
        source.update(null);
        handleDetectedWebcamLoss();
      }
    });
    if (isStreamHealthy(stream)) {
      source.update(stream);
      return stream;
    }
    stream.getTracks().forEach((t) => t.stop());
    return null;
  }, [handleDetectedWebcamLoss, source]);

  const acquireStream = useCallback(async (): Promise<MediaStream | null> => {
    const currentStream = source.read().stream;
    if (currentStream && isStreamHealthy(currentStream)) {
      return currentStream;
    }
    source.stop();

    const handoff = consumePrecheckWebcamHandoff() ?? consumeRuntimeWebcamHandoff();
    if (handoff?.active) {
      return acceptOrRejectStream(handoff);
    }

    if (!autoAcquireOnStart) return null;
    if (!supportsUserMediaApi()) return null;
    try {
      const stream = await requestUserMediaVideo();
      return acceptOrRejectStream(stream);
    } catch {
      return null;
    }
  }, [autoAcquireOnStart, acceptOrRejectStream, source]);

  const forceStopCapture = useCallback(() => {
    source.stop();
    clearPrecheckWebcamHandoff(true);
    clearRuntimeWebcamHandoff(true);
  }, [source]);

  useEffect(() => {
    const wasMonitoring = prevMonitorRef.current;
    if (wasMonitoring && !monitorStream && !preserveStreamOnUnmount) {
      forceStopCapture();
    }
    prevMonitorRef.current = monitorStream;
  }, [forceStopCapture, monitorStream, preserveStreamOnUnmount]);

  useEffect(() => {
    if (!monitorStream) return;
    const timer = setInterval(() => {
      const alive = isStreamHealthy(source.read().stream);
      if (source.read().streamActive && !alive) {
        handleDetectedWebcamLoss();
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [enabled, handleDetectedWebcamLoss, monitorStream, source]);

  useEffect(() => {
    if (!monitorStream) {
      initialExpectationCheckedRef.current = false;
      return;
    }
    if (initialExpectationCheckedRef.current) return;
    initialExpectationCheckedRef.current = true;
    let alive = true;
    void (async () => {
      const stream = await acquireStream();
      if (!alive) return;
      if (!stream && expectInitialStream && !source.read().streamActive) {
        handleDetectedWebcamLoss();
      }
    })();
    return () => {
      alive = false;
    };
  }, [acquireStream, expectInitialStream, handleDetectedWebcamLoss, monitorStream, source]);

  useEffect(
    () => () => {
      const phase = getAnticheatPhase(contestId);
      const shouldPreserveStream =
        preserveStreamOnUnmount && phase !== "TERMINATING" && phase !== "TERMINAL";
      if (shouldPreserveStream) {
        const stream = source.read().stream;
        if (stream?.active) {
          source.update(null);
          setRuntimeWebcamHandoff(stream);
          clearPrecheckWebcamHandoff(true);
          return;
        }
      }
      forceStopCapture();
    },
    [contestId, forceStopCapture, preserveStreamOnUnmount, source]
  );

  return {
    uploadSessionId,
    streamActive,
    forceStopCapture,
    stream,
  };
};

export default useAnticheatWebcamCapture;
