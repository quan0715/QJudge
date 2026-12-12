import type { ContestDetail, ContestType, ExamStatusType } from "@/core/entities/contest.entity";

type ContestTypeTarget = Pick<ContestDetail, "contestType"> | null | undefined;
type ParticipantTarget =
  | Pick<ContestDetail, "hasJoined" | "canParticipate">
  | null
  | undefined;
type ExamStatusTarget = Pick<ContestDetail, "examStatus"> | null | undefined;
type WorkspaceNavigationTarget =
  | Pick<ContestDetail, "examStatus" | "hasJoined">
  | null
  | undefined;
type StrictSubmittedTarget =
  | Pick<ContestDetail, "examStatus" | "cheatDetectionEnabled" | "endTime">
  | null
  | undefined;
type MonitoringTarget =
  | Pick<ContestDetail, "isExamMonitored">
  | null
  | undefined;
type ExitTarget =
  | Pick<ContestDetail, "isExamMonitored" | "status" | "examStatus">
  | null
  | undefined;

const EXAM_STARTED_STATUSES = new Set<ExamStatusType>([
  "in_progress",
  "paused",
  "locked",
  "submitted",
]);

const ACTIVE_ATTEMPT_STATUSES = new Set<ExamStatusType>([
  "in_progress",
  "paused",
  "locked",
]);

const isExamStatusIn = (
  status: ExamStatusType | undefined,
  allowed: Set<ExamStatusType>,
): boolean => (status ? allowed.has(status) : false);

/**
 * A student of this contest: eligible through classroom membership, or
 * already holding an attempt record. The record is created by the first
 * check-in or start, so eligibility alone must count -- there is no
 * registration step that would have created it earlier.
 */
export const isContestParticipant = (contest: ParticipantTarget): boolean =>
  !!contest?.hasJoined || !!contest?.canParticipate;

export const hasStartedExam = (contest: ExamStatusTarget): boolean =>
  !!contest && isExamStatusIn(contest.examStatus, EXAM_STARTED_STATUSES);

export const shouldLockContestWorkspaceNavigation = (
  contest: WorkspaceNavigationTarget,
): boolean =>
  !!contest?.hasJoined &&
  isExamStatusIn(contest.examStatus, ACTIVE_ATTEMPT_STATUSES);

const parseEndTimeMs = (endTime: string | undefined): number | null => {
  if (!endTime) return null;
  const parsed = Date.parse(endTime);
  return Number.isNaN(parsed) ? null : parsed;
};

export const isStrictSubmittedBeforeEnd = (
  contest: StrictSubmittedTarget,
  nowMs: number = Date.now(),
): boolean => {
  if (!contest?.cheatDetectionEnabled) return false;
  if (contest.examStatus !== "submitted") return false;

  const endMs = parseEndTimeMs(contest.endTime);
  if (endMs === null) return true;
  return nowMs < endMs;
};

export const isExamMonitoringActive = (
  contest: MonitoringTarget,
): boolean => !!contest?.isExamMonitored;

export const shouldWarnOnExit = (
  contest: ExitTarget,
  hasEnded: boolean,
): boolean => {
  return !!contest?.isExamMonitored && contest.status === "published" && !hasEnded &&
    isExamStatusIn(contest.examStatus, ACTIVE_ATTEMPT_STATUSES);
};

export const getContestType = (
  contest: ContestTypeTarget,
): ContestType | undefined => contest?.contestType;
