import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { DeviceMonitoringPlan } from "../../domain/anticheatModulePolicy";
import {
  isExamFullscreen,
  observeExamDisplayMode,
} from "../../anticheat/fullscreenAdapter";
import {
  clearPrecheckScreenShareHandoff,
  setPrecheckScreenShareHandoff,
  peekPrecheckScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import {
  clearPrecheckWebcamHandoff,
  setPrecheckWebcamHandoff,
  peekPrecheckWebcamHandoff,
} from "@/features/contest/anticheat/webcamHandoffStore";
import { setAnticheatPhase } from "@/features/contest/anticheat/orchestrator";
import {
  applyPreflightFailureToEnvChecks,
  type CheckItem,
  createEnvironmentChecks,
  interactionError,
  runEnvChecks,
  inspectDisplays,
  updateCheck,
  type PreflightValidationFailure,
} from "./precheckEnvironment";
import {
  requestUserMediaVideo,
  supportsUserMediaApi,
} from "@/features/contest/anticheat/mediaApi";
import { isStreamHealthy, isStreamLive } from "@/features/contest/anticheat/mediaStreamHealth";
import { checkGraphicsEnvironment } from "@/features/contest/detectors/graphicsEnvironmentCheck";

function clearCaptures() {
  clearPrecheckScreenShareHandoff(true);
  clearPrecheckWebcamHandoff(true);
}

type Options = {
  captureKey: string;
  contestId?: string;
  preview: boolean;
  active: boolean;
  preparing: boolean;
  requirements: DeviceMonitoringPlan["precheck"];
};

export function usePrecheckEnvironment({ contestId, captureKey, preview, active, preparing, requirements }: Options) {
  const { t } = useTranslation(["contest", "common"]);
  const { requireScreenShare, requireSingleMonitor, requireWebcam } = requirements;
  const [results, setEnvChecks] = useState<CheckItem[]>(() => createEnvironmentChecks(t, requirements));
  const [envTestRunning, setEnvTestRunning] = useState(false);
  const lastInteractionAtRef = useRef(0);
  const newChecks = useCallback(() => createEnvironmentChecks(t, {
    requireScreenShare, requireSingleMonitor, requireWebcam,
  }), [requireScreenShare, requireSingleMonitor, requireWebcam, t]);

  const localized = useMemo(() => newChecks(), [newChecks]);
  const sameRequirements = results.length === localized.length &&
    results.every((item, index) => item.id === localized[index].id);
  const [checkedKey, setCheckedKey] = useState(captureKey);
  if (captureKey !== checkedKey || !sameRequirements) {
    setCheckedKey(captureKey);
    setEnvChecks(localized);
    setEnvTestRunning(false);
  }
  const envChecks = useMemo(() => localized.map((check, index) =>
    sameRequirements ? { ...results[index], label: check.label } : check
  ), [localized, results, sameRequirements]);

  const resetEnvironment = useCallback(() => {
    clearCaptures();
    setEnvChecks(newChecks());
  }, [newChecks]);

  const failCheck = useCallback((failure: PreflightValidationFailure) => {
    applyPreflightFailureToEnvChecks(failure, setEnvChecks, setEnvTestRunning, t);
  }, [t]);

  const requestMonitorScreenShare = useCallback(async (): Promise<{
    granted: boolean;
    displaySurface: string | null;
    detail: string;
  }> => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return {
        granted: false,
        displaySurface: null,
        detail: t("precheck.environment.errors.browserNotSupported"),
      };
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      const displaySurface = track?.getSettings?.().displaySurface;

      setPrecheckScreenShareHandoff(stream);

      return {
        granted: true,
        displaySurface: displaySurface ?? null,
        detail:
          displaySurface === "monitor"
            ? t("precheck.environment.checks.sharing")
            : t("precheck.environment.errors.notMonitor"),
      };
    } catch {
      clearPrecheckScreenShareHandoff(true);
      return {
        granted: false,
        displaySurface: null,
        detail: t("precheck.environment.errors.sharingFailed"),
      };
    }
  }, [t]);

  const requestWebcamCapture = useCallback(async () => {
    if (!supportsUserMediaApi()) {
      return { granted: false, detail: t("precheck.environment.errors.webcamUnsupported", "此瀏覽器不支援 Webcam。") };
    }
    try {
      const stream = await requestUserMediaVideo();
      if (isStreamHealthy(stream)) {
        setPrecheckWebcamHandoff(stream);
        return { granted: true, detail: t("precheck.environment.checks.webcam", "Webcam") };
      }
      stream.getTracks().forEach(track => track.stop());
    } catch {
      // A denied request and an unusable track both require another grant.
    }
    clearPrecheckWebcamHandoff(true);
    return { granted: false, detail: t("precheck.environment.errors.webcamFailed", "Webcam 無法使用，請重新授權。") };
  }, [t]);

  // Initialize precheck phase and clear stale handoffs once per route entry.
  useEffect(() => {
    if (!contestId) return;
    if (!preview) {
      setAnticheatPhase(contestId, "PRECHECK");
    }
    clearCaptures();
    return preview ? clearCaptures : undefined;
  }, [contestId, captureKey, preview]);

  useEffect(() => {
    const markInteracted = () => {
      lastInteractionAtRef.current = Date.now();
    };
    document.addEventListener("pointerdown", markInteracted, true);
    document.addEventListener("keydown", markInteracted, true);
    return () => {
      document.removeEventListener("pointerdown", markInteracted, true);
      document.removeEventListener("keydown", markInteracted, true);
    };
  }, []);

  const nextCheck = envChecks.find(item => item.status !== "pass");
  useEffect(() => {
    if (!active || envTestRunning || !nextCheck) return;
    if (nextCheck.id === "interaction" && (nextCheck.status === "pending" || nextCheck.status === "blocked")) {
      const error = interactionError(t, lastInteractionAtRef.current);
      updateCheck(setEnvChecks, "interaction", error ? "fail" : "pass", error);
      return;
    }
    if (nextCheck.status !== "pending") return;
    if (nextCheck.id === "graphics") {
      const { failure } = checkGraphicsEnvironment();
      updateCheck(setEnvChecks, "graphics", failure ? "fail" : "pass",
        failure ? t(`precheck.environment.errors.${failure}`) : undefined);
    } else if (nextCheck.id === "singleMonitor") {
      let cancelled = false;
      void inspectDisplays(t).then(result => {
        if (!cancelled && result) updateCheck(setEnvChecks, "singleMonitor", result.status, result.detail);
      });
      return () => { cancelled = true; };
    }
  }, [active, envTestRunning, nextCheck, t]);

  const runEnvironmentChecks = async () => {
    if (!nextCheck || envTestRunning) return;
    await runEnvChecks({
      t,
      ...requirements,
      checkId: nextCheck.id,
      requestMonitorScreenShare,
      requestWebcamCapture,
      lastInteractionAt: lastInteractionAtRef.current,
      setEnvChecks,
      setEnvTestRunning,
    });
  };

  // Watch both captures even if the student returns to an earlier step.
  const sharingPassed = envChecks.some(item => item.id === "shareScreen" && item.status === "pass");
  const cameraPassed = envChecks.some(item => item.id === "webcam" && item.status === "pass");
  useEffect(() => {
    if (preparing) return;
    const watch = (id: "shareScreen" | "webcam", stream: MediaStream | null) => {
      const lost = () => {
        const screen = id === "shareScreen";
        const detail = screen
          ? t("precheck.environment.errors.sharingInterrupted")
          : t("precheck.environment.errors.webcamFailed");
        if (screen) clearPrecheckScreenShareHandoff(true);
        else clearPrecheckWebcamHandoff(true);
        updateCheck(setEnvChecks, id, "fail", detail);
      };
      if (!stream) {
        lost();
        return;
      }
      const track = stream.getVideoTracks()[0];
      // Calling track.stop() (including handoff expiry) need not fire ended.
      const verify = () => {
        if (!(id === "webcam" ? isStreamHealthy(stream) : isStreamLive(stream))) lost();
      };
      track?.addEventListener("ended", lost);
      const timer = window.setInterval(verify, 1000);
      verify();
      return () => {
        track?.removeEventListener("ended", lost);
        window.clearInterval(timer);
      };
    };
    const unwatchScreen = sharingPassed && watch("shareScreen", peekPrecheckScreenShareHandoff());
    const unwatchCamera = cameraPassed && watch("webcam", peekPrecheckWebcamHandoff());
    return () => {
      if (unwatchScreen) unwatchScreen();
      if (unwatchCamera) unwatchCamera();
    };
  }, [sharingPassed, cameraPassed, preparing, t]);

  const fullscreenPassed = envChecks.some((item) => item.id === "fullscreen" && item.status === "pass");
  useEffect(() => {
    if (!fullscreenPassed || preparing) return;
    const verify = () => {
      if (isExamFullscreen()) return;
      const detail = t("precheck.environment.errors.fullscreenFailed");
      applyPreflightFailureToEnvChecks({ checkId: "fullscreen", detail }, setEnvChecks, setEnvTestRunning, t);
    };
    document.addEventListener("fullscreenchange", verify);
    const unsubscribe = observeExamDisplayMode(verify);
    verify();
    return () => {
      document.removeEventListener("fullscreenchange", verify);
      unsubscribe();
    };
  }, [fullscreenPassed, preparing, t]);

  return {
    envChecks, envTestRunning, nextCheck, sharingPassed, cameraPassed,
    resetEnvironment, failCheck, runEnvironmentChecks,
  };
}
