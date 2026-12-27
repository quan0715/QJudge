import type React from "react";
import {
    isExamFullscreen,
    requestExamFullscreen,
} from "../../anticheat/fullscreenAdapter";
import { DisplayCheckService, type DisplayDiagnostics } from "@/features/contest/detectors/displayCheckService";
import { checkGraphicsEnvironment } from "@/features/contest/detectors/graphicsEnvironmentCheck";
import {
    clearPrecheckScreenShareHandoff,
    peekPrecheckScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import {
    clearPrecheckWebcamHandoff,
    peekPrecheckWebcamHandoff,
} from "@/features/contest/anticheat/webcamHandoffStore";
import { isStreamLive, isStreamHealthy } from "@/features/contest/anticheat/mediaStreamHealth";
import { withTimeout } from "@/shared/utils/withTimeout";
import {
    type TranslateFn, type CheckStatus, type CheckItem, type EnvCheckId,
    type PreflightValidationFailure, type PrecheckObservation,
    type PreflightValidationResult, ENV_CHECK_ORDER, type PrecheckRequirements,
    interactionError,
} from "./precheckChecks";

export {
  type CheckStatus, type CheckItem, type EnvCheckId, type PreflightValidationFailure,
  type PrecheckObservation, type PreflightValidationResult,
  PRECHECK_RECENT_INTERACTION_WINDOW_MS, eligibilityChecks, createEnvironmentChecks,
  groupEligibilityChecks, environmentRowId, groupEnvironmentChecks, interactionError,
  checkLabels,
} from "./precheckChecks";

const PRECHECK_FULLSCREEN_TIMEOUT_MS = 4000;
const PRECHECK_SHARE_RECHECK_DELAY_MS = 350;
const PRECHECK_MIN_RUNNING_MS = 1000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

const displayService = new DisplayCheckService();

const singleMonitorError = (t: TranslateFn, diagnostics: DisplayDiagnostics) => {
  if (!diagnostics.supportsScreenDetails) return t("precheck.environment.errors.browserNotSupported");
  if (!diagnostics.screenCount) return t("precheck.environment.errors.noScreenDetails");
  if (diagnostics.isExtended || diagnostics.screenCount > 1) {
    return t("precheck.environment.errors.multiMonitor", { count: diagnostics.screenCount });
  }
  return undefined;
};

// Passive checks never open a permission dialog. An unknown count still needs the manual check.
export const inspectDisplays = async (t: TranslateFn) => {
  const result = await displayService.check({ requestPermission: false });
  if (result.isExtended || (result.screenCount ?? 0) > 1) {
    return { status: "fail" as const, detail: t("precheck.environment.errors.multipleDisplays") };
  }
  if (result.screenCount === 1) return { status: "pass" as const };
  return null;
};

export const updateCheck = (
  setter: React.Dispatch<React.SetStateAction<CheckItem[]>>,
  id: string,
  status: CheckStatus,
  detail?: string
) => {
  setter((prev) =>
    prev.map((item) => (item.id === id ? { ...item, status, detail } : item))
  );
};

export const applyPreflightFailureToEnvChecks = (
  failure: PreflightValidationFailure,
  setEnvChecks: React.Dispatch<React.SetStateAction<CheckItem[]>>,
  setEnvTestRunning: React.Dispatch<React.SetStateAction<boolean>>,
  t: TranslateFn
) => {
  const failureIndex = ENV_CHECK_ORDER.indexOf(failure.checkId);
  if (failureIndex < 0) return;

  setEnvChecks((prev) =>
    prev.map((item) => {
      const itemId = item.id as EnvCheckId;
      const idx = ENV_CHECK_ORDER.indexOf(itemId);
      if (idx === failureIndex) {
        return {
          ...item,
          status: "fail" as const,
          detail: failure.detail,
        };
      }
      if (idx > failureIndex) {
        const depName = failure.checkId === "graphics"
          ? t("precheck.environment.checks.graphics")
          : failure.checkId === "singleMonitor"
          ? t("precheck.environment.checks.monitor")
          : failure.checkId === "shareScreen"
            ? t("precheck.environment.checks.sharing")
            : failure.checkId === "webcam"
              ? t("precheck.environment.checks.webcam", "Webcam")
            : failure.checkId === "fullscreen"
              ? t("precheck.environment.checks.fullscreen")
              : t("precheck.environment.checks.interaction");
        return {
          ...item,
          status: "blocked" as const,
          detail: t("precheck.environment.errors.dependencyPrefix", { name: depName }),
        };
      }
      return item;
    })
  );
  setEnvTestRunning(false);
  if (failure.clearShareHandoff) {
    clearPrecheckScreenShareHandoff(true);
  }
  if (failure.clearWebcamHandoff) {
    clearPrecheckWebcamHandoff(true);
  }
};

export const runStartPreflightValidation = async (
  t: TranslateFn,
  { requireScreenShare, requireSingleMonitor, requireWebcam }: PrecheckRequirements,
): Promise<PreflightValidationResult> => {
  const observation: PrecheckObservation = { fullscreen: isExamFullscreen() };
  const fail = (failure: PreflightValidationFailure): PreflightValidationResult => ({
    failure,
    checkedAt: Date.now(),
    observation,
  });

  const graphics = checkGraphicsEnvironment();
  if (graphics.failure) {
    return fail({
      checkId: "graphics",
      detail: t(`precheck.environment.errors.${graphics.failure}`),
      clearShareHandoff: true,
      clearWebcamHandoff: true,
    });
  }

  if (requireSingleMonitor) {
    const diagnostics = await displayService.check();
    if (diagnostics.screenCount !== null) {
      observation.screen_count = diagnostics.screenCount;
    }
    observation.is_extended = diagnostics.isExtended;
    const detail = singleMonitorError(t, diagnostics);
    if (detail) {
      return fail({ checkId: "singleMonitor", detail, clearShareHandoff: true });
    }
  }

  if (requireScreenShare) {
    const handoffStream = peekPrecheckScreenShareHandoff();
    if (!handoffStream) {
      return fail({
        checkId: "shareScreen",
        detail: t("precheck.environment.errors.sharingInterrupted"),
        clearShareHandoff: true,
      });
    }
    if (!isStreamLive(handoffStream)) {
      return fail({
        checkId: "shareScreen",
        detail: t("precheck.environment.errors.sharingInterrupted"),
        clearShareHandoff: true,
      });
    }
    const screenTrack = handoffStream.getVideoTracks()[0];
    const settings = (screenTrack?.getSettings?.() || {}) as MediaTrackSettings & { displaySurface?: string };
    if (typeof settings.displaySurface === "string") {
      observation.display_surface = settings.displaySurface;
    }
    if (settings.displaySurface !== "monitor") {
      return fail({
        checkId: "shareScreen",
        detail: t("precheck.environment.errors.notMonitor"),
        clearShareHandoff: true,
      });
    }
  }

  if (requireWebcam) {
    const handoffWebcam = peekPrecheckWebcamHandoff();
    const webcamHealthy = isStreamHealthy(handoffWebcam);
    observation.webcam_granted = webcamHealthy;
    if (!webcamHealthy) {
      return fail({
        checkId: "webcam",
        detail: t("precheck.environment.errors.webcamFailed", "Webcam 無法使用，請重新授權。"),
        clearWebcamHandoff: true,
      });
    }
  }

  observation.fullscreen = isExamFullscreen();
  if (!observation.fullscreen) {
    return fail({
      checkId: "fullscreen",
      detail: t("precheck.environment.errors.fullscreenFailed"),
    });
  }

  return { failure: null, observation, checkedAt: Date.now() };
};

interface RunEnvChecksOptions extends PrecheckRequirements {
  t: TranslateFn;
  checkId: string;
  requestMonitorScreenShare: () => Promise<{
    granted: boolean;
    displaySurface: string | null;
    detail: string;
  }>;
  requestWebcamCapture: () => Promise<{
    granted: boolean;
    detail: string;
  }>;
  lastInteractionAt: number;
  setEnvChecks: React.Dispatch<React.SetStateAction<CheckItem[]>>;
  setEnvTestRunning: React.Dispatch<React.SetStateAction<boolean>>;
}

export const runEnvChecks = async ({
  t,
  requireScreenShare,
  requireSingleMonitor,
  requireWebcam,
  checkId,
  requestMonitorScreenShare,
  requestWebcamCapture,
  lastInteractionAt,
  setEnvChecks,
  setEnvTestRunning,
}: RunEnvChecksOptions) => {
  setEnvTestRunning(true);

  const startedAt = Date.now();
  const markRunning = (id: string, detail: string) => updateCheck(setEnvChecks, id, "running", detail);
  const finalizeCheck = async (id: string, status: "pass" | "fail", detail?: string) => {
    const remaining = PRECHECK_MIN_RUNNING_MS - (Date.now() - startedAt);
    if (remaining > 0) await sleep(remaining);
    updateCheck(setEnvChecks, id, status, detail);
  };
  const markBlocked = (id: string, detail: string) => {
    updateCheck(setEnvChecks, id, "blocked", detail);
  };
  const failShareAndBlock = async (detail: string) => {
    await finalizeCheck("shareScreen", "fail", detail);
    const depMsg = t("precheck.environment.errors.dependencyPrefix", {
      name: t("precheck.environment.checks.sharing"),
    });
    markBlocked("fullscreen", depMsg);
    clearPrecheckScreenShareHandoff(true);
  };
  const blockRemainingAfterSingleMonitor = () => {
    const depMsg = t("precheck.environment.errors.dependencyPrefix", {
      name: t("precheck.environment.checks.monitor"),
    });
    if (requireScreenShare) {
      markBlocked("shareScreen", depMsg);
    }
    if (requireWebcam) {
      markBlocked("webcam", depMsg);
    }
    markBlocked("fullscreen", depMsg);
    markBlocked("interaction", depMsg);
    clearPrecheckScreenShareHandoff(true);
    clearPrecheckWebcamHandoff(true);
  };

  try {
    if (checkId === "graphics") {
      markRunning("graphics", t("precheck.environment.status.checking"));
      const graphics = checkGraphicsEnvironment();
      if (graphics.failure) {
        await finalizeCheck("graphics", "fail", t(`precheck.environment.errors.${graphics.failure}`));
        applyPreflightFailureToEnvChecks({
          checkId: "graphics",
          detail: t(`precheck.environment.errors.${graphics.failure}`),
          clearShareHandoff: true,
          clearWebcamHandoff: true,
        }, setEnvChecks, setEnvTestRunning, t);
        return;
      }
      await finalizeCheck("graphics", "pass");
      return;
    }

    if (checkId === "singleMonitor") {
      markRunning("singleMonitor", t("precheck.environment.status.checking"));
      const detail = singleMonitorError(t, await displayService.check());
      if (detail) {
        await finalizeCheck("singleMonitor", "fail", detail);
        blockRemainingAfterSingleMonitor();
        return;
      }
      await finalizeCheck(
        "singleMonitor",
        "pass",
        t("precheck.environment.status.monitorCount", { count: 1 })
      );
    }

    if (checkId === "shareScreen") {
      markRunning("shareScreen", t("precheck.environment.requirements.sharing"));
      const shareResult = await requestMonitorScreenShare();
      if (!shareResult.granted) {
        await failShareAndBlock(shareResult.detail);
        return;
      }

      if (requireSingleMonitor) {
        await sleep(PRECHECK_SHARE_RECHECK_DELAY_MS);
        const detail = singleMonitorError(t, await displayService.check());
        if (detail) {
          updateCheck(setEnvChecks, "singleMonitor", "fail", detail);
          blockRemainingAfterSingleMonitor();
          return;
        }
      }

      if (shareResult.displaySurface !== "monitor") {
        await failShareAndBlock(t("precheck.environment.errors.notMonitor"));
        return;
      }
      await finalizeCheck("shareScreen", "pass");
    }

    if (checkId === "webcam") {
      markRunning("webcam", t("precheck.environment.checks.webcam", "Webcam"));
      const webcamResult = await requestWebcamCapture();
      if (!webcamResult.granted) {
        await finalizeCheck("webcam", "fail", webcamResult.detail);
        const depMsg = t("precheck.environment.errors.dependencyPrefix", {
          name: t("precheck.environment.checks.webcam", "Webcam"),
        });
        markBlocked("fullscreen", depMsg);
        clearPrecheckWebcamHandoff(true);
        return;
      }
      await finalizeCheck("webcam", "pass");
    }

    if (checkId === "fullscreen") {
      markRunning("fullscreen", t("precheck.environment.status.checking"));
      try {
        const enteredFullscreen = await withTimeout(
          requestExamFullscreen(),
          PRECHECK_FULLSCREEN_TIMEOUT_MS,
          "requestFullscreen timeout"
        );
        if (enteredFullscreen && isExamFullscreen()) {
          // Verify input again after permission dialogs, before enabling review.
          const error = interactionError(t, lastInteractionAt);
          updateCheck(setEnvChecks, "interaction", error ? "fail" : "pass", error);
          await finalizeCheck("fullscreen", "pass");
        } else {
          await finalizeCheck("fullscreen", "fail", t("precheck.environment.errors.fullscreenFailed"));
        }
      } catch {
        await finalizeCheck("fullscreen", "fail", t("precheck.environment.errors.fullscreenTimeout"));
      }
    }
    if (checkId === "interaction") {
      markRunning("interaction", t("precheck.environment.status.checking"));
      const error = interactionError(t, lastInteractionAt);
      await finalizeCheck("interaction", error ? "fail" : "pass", error);
    }
  } finally {
    setEnvTestRunning(false);
  }
};
