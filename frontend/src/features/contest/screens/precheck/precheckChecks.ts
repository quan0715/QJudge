import type { ContestDetail } from "@/core/entities/contest.entity";
import type { DeviceMonitoringPlan } from "../../domain/anticheatModulePolicy";
import type { TFunction } from "i18next";

export type TranslateFn = TFunction;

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

export const ENV_CHECK_ORDER: EnvCheckId[] = [
  "graphics",
  "singleMonitor",
  "interaction",
  "shareScreen",
  "webcam",
  "fullscreen",
];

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

export type PrecheckRequirements = DeviceMonitoringPlan["precheck"];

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
