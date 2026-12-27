import type { ContestDetail } from "@/core/entities/contest.entity";
import type { DeviceMonitoringPlan } from "../../domain/anticheatModulePolicy";
import type React from "react";
import type { TFunction } from "i18next";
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

type TranslateFn = TFunction;

export type CheckStatus = "pending" | "running" | "pass" | "fail" | "blocked";

export interface CheckItem {
  id: string;
  label: string;
  status: CheckStatus;
  detail?: string;
}

export type EnvCheckId =
  | "graphics"
  | "singleMonitor"
  | "shareScreen"
  | "webcam"
  | "fullscreen"
  | "interaction";

export interface PreflightValidationFailure {
  checkId: EnvCheckId;
  detail: string;
  clearShareHandoff?: boolean;
  clearWebcamHandoff?: boolean;
}

/**
 * What the browser actually observed during the final pre-flight, so the
 * caller can send it to the server as a record instead of re-querying the
 * display and stream APIs a second time.
 */
export interface PrecheckObservation {
  screen_count?: number;
  is_extended?: boolean;
  display_surface?: string;
  fullscreen: boolean;
  webcam_granted?: boolean;
}

export interface PreflightValidationResult {
  checkedAt: number;
  failure: PreflightValidationFailure | null;
  observation: PrecheckObservation;
}

export const PRECHECK_RECENT_INTERACTION_WINDOW_MS = 30000;

const ENV_CHECK_ORDER: EnvCheckId[] = [
  "graphics",
  "singleMonitor",
  "interaction",
  "shareScreen",
  "webcam",
  "fullscreen",
];

const PRECHECK_FULLSCREEN_TIMEOUT_MS = 4000;
const PRECHECK_SHARE_RECHECK_DELAY_MS = 350;
const PRECHECK_MIN_RUNNING_MS = 1000;

const withTimeout = async <T,>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    });
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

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

type Eligibility = Pick<ContestDetail, "examStatus" | "allowMultipleJoins" | "attendanceCheckEnabled" | "attendancePatrol"> & {
  attendanceStatus?: Pick<NonNullable<ContestDetail["attendanceStatus"]>, "attendanceRequired" | "checkInStatus">;
};

export function eligibilityChecks(t: TranslateFn, contest: Eligibility, preview: boolean): CheckItem[] {
  const participating = preview || !!contest.examStatus;
  const submitted = !preview && contest.examStatus === "submitted";
  const checks: CheckItem[] = [
    {
      id: "participation",
      label: t("precheck.eligibility.participation"),
      status: participating ? "pass" : "fail",
      detail: t(participating ? "precheck.eligibility.status.passed" : "precheck.eligibility.status.failed"),
    },
    {
      id: "submitted",
      label: t("precheck.eligibility.submission"),
      status: submitted && !contest.allowMultipleJoins ? "fail" : "pass",
      detail: !submitted ? t("precheck.eligibility.status.noSubmission")
        : contest.allowMultipleJoins ? t("precheck.eligibility.status.submittedAllowed")
        : t("precheck.eligibility.status.submittedDenied"),
    },
  ];
  const attendance = contest.attendanceStatus;
  const required = preview
    ? !contest.attendancePatrol && (contest.attendanceCheckEnabled || attendance?.attendanceRequired)
    : attendance?.attendanceRequired;
  if (required) {
    const ready = preview || attendance?.checkInStatus === "photo_confirmed" || attendance?.checkInStatus === "teacher_assisted";
    checks.push({
      id: "attendance",
      label: t("precheck.eligibility.attendance", "考試簽到"),
      status: ready ? "pass" : "fail",
      detail: ready ? t("precheck.eligibility.status.attendancePassed", "已完成考試簽到。")
        : t("precheck.eligibility.status.attendanceRequired", "請先在競賽主頁完成簽到。"),
    });
  }
  return checks;
}

type PrecheckRequirements = DeviceMonitoringPlan["precheck"];

export const createEnvironmentChecks = (
  t: TranslateFn,
  filter: PrecheckRequirements
): CheckItem[] => {
  const checks: CheckItem[] = [
    { id: "graphics", label: t("precheck.environment.checks.graphics"), status: "pending" },
  ];
  if (filter.requireSingleMonitor) {
    checks.push(
      { id: "singleMonitor", label: t("precheck.environment.checks.monitor"), status: "pending" },
    );
  }
  checks.push({ id: "interaction", label: t("precheck.environment.checks.interaction"), status: "pending" });
  if (filter.requireScreenShare) {
    checks.push(
      { id: "shareScreen", label: t("precheck.environment.checks.sharing"), status: "pending" },
    );
  }
  if (filter.requireWebcam) {
    checks.push({ id: "webcam", label: t("precheck.environment.checks.webcam", "Webcam"), status: "pending" });
  }
  checks.push({ id: "fullscreen", label: t("precheck.environment.checks.fullscreen"), status: "pending" });
  return checks;
};

interface CheckGroup {
  id: string;
  label: string;
  members: string[];
  pendingDetail?: (member: CheckItem) => string | undefined;
  passDetail?: (members: CheckItem[]) => string | undefined;
}

const mergeGroup = (group: CheckGroup, members: CheckItem[]): CheckItem => {
  const base = { id: group.id, label: group.label };
  const failed = members.find((item) => item.status === "fail");
  if (failed) return { ...base, status: "fail", detail: failed.detail };
  const running = members.find((item) => item.status === "running");
  if (running) return { ...base, status: "running", detail: running.detail };
  const blocked = members.find((item) => item.status === "blocked");
  if (blocked) return { ...base, status: "blocked", detail: blocked.detail };
  if (members.every((item) => item.status === "pass")) {
    return { ...base, status: "pass", detail: group.passDetail?.(members) };
  }
  const pending = members.find((item) => item.status === "pending");
  if (pending && group.pendingDetail) {
    return { ...base, status: "pending", detail: group.pendingDetail(pending) };
  }
  // Part of the group is done and the rest is next in line: still in progress.
  if (members.some((item) => item.status === "pass")) return { ...base, status: "running" };
  return { ...base, status: "pending" };
};

/**
 * The checks stay separate internally (each has its own failure and is sent to
 * the server as recorded), but students see them as a few plain steps.
 */
const groupChecks = (items: CheckItem[], groups: CheckGroup[]): CheckItem[] => {
  const rows: CheckItem[] = [];
  const emitted = new Set<string>();
  for (const item of items) {
    const group = groups.find((candidate) => candidate.members.includes(item.id));
    if (!group) {
      rows.push(item);
    } else if (!emitted.has(group.id)) {
      emitted.add(group.id);
      rows.push(mergeGroup(group, items.filter((member) => group.members.includes(member.id))));
    }
  }
  return rows;
};

export const groupEligibilityChecks = (items: CheckItem[], t: TranslateFn): CheckItem[] =>
  groupChecks(items, [
    {
      id: "eligibility",
      label: t("precheck.eligibility.group"),
      members: ["participation", "submitted"],
      // Plain re-entry notes stay visible; the usual case just says it passed.
      passDetail: (members) => {
        const submitted = members.find((item) => item.id === "submitted");
        return submitted?.detail === t("precheck.eligibility.status.noSubmission")
          ? t("precheck.eligibility.status.passed")
          : submitted?.detail;
      },
    },
  ]);

const deviceChecks = ["graphics", "singleMonitor", "interaction"];

export const environmentRowId = (id: string) => deviceChecks.includes(id) ? "device" : id;

// Only the presentation is grouped. Keep individual checks for retries and the entry record.
export const groupEnvironmentChecks = (items: CheckItem[], t: TranslateFn): CheckItem[] =>
  groupChecks(items, [{
    id: "device",
    label: t("precheck.environment.checks.graphics"),
    members: deviceChecks,
    pendingDetail: (item) => item.id === "singleMonitor"
      ? t("precheck.environment.requirements.screen")
      : undefined,
  }]);

export const interactionError = (t: TranslateFn, lastInteractionAt: number) => {
  if (!document.hasFocus()) return t("precheck.environment.errors.focusFailed");
  if (!lastInteractionAt || Date.now() - lastInteractionAt > PRECHECK_RECENT_INTERACTION_WINDOW_MS) {
    return t("precheck.environment.errors.interactionFailed");
  }
  return undefined;
};

export const checkLabels = (t: TranslateFn): Record<CheckStatus, string> => ({
  pending: t("precheck.environment.status.pending"),
  running: t("precheck.environment.status.checking"),
  pass: t("precheck.environment.status.passed"),
  fail: t("common:status.notPassed"),
  blocked: t("common:status.notPassed"),
});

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
