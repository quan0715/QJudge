import { isSubmissionInProgress } from "@/core/config/status.config";
import { candidateEnd } from "./individualTiming";

/**
 * Where an exam stands for one student. The class list, its preview dialog, the exam page and the
 * report page all name it from this one value, so the words and colours never drift apart.
 */
export type StudentExamStatus = "upcoming" | "running" | "locked" | "submitted" | "unpublished" | "published" | "absent" | "judging" | "closed" | "collecting";

export interface StudentExamStatusInput {
  startMs: number;
  endMs: number;
  nowMs: number;
  /** The student handed in (or the attempt was closed for them). */
  submitted: boolean;
  resultsPublished: boolean;
  /** False only when the student is known not to have taken part. */
  participated: boolean;
}

export const STUDENT_EXAM_STATUS_TONE = {
  upcoming: "neutral",
  running: "success",
  locked: "danger",
  submitted: "success",
  unpublished: "neutral",
  published: "success",
  absent: "neutral",
  judging: "neutral",
  closed: "neutral",
  collecting: "neutral",
} as const satisfies Record<StudentExamStatus, "neutral" | "success" | "danger">;

export function resolveStudentExamStatus({
  startMs,
  endMs,
  nowMs,
  submitted,
  resultsPublished,
  participated,
}: StudentExamStatusInput): StudentExamStatus {
  const ended = Number.isFinite(endMs) && nowMs >= endMs;
  // Published results are final, even for a student who handed in before the scheduled end.
  if (resultsPublished && (submitted || ended)) return participated ? "published" : "absent";
  if (!Number.isFinite(startMs) || nowMs < startMs) return "upcoming";
  if (ended) return "unpublished";
  return submitted ? "submitted" : "running";
}

/** The fields of a contest the student-facing status reads. */
export interface StudentContestTarget {
  startTime?: string;
  endTime?: string;
  hasJoined?: boolean;
  canParticipate?: boolean;
  examStatus?: "not_started" | "in_progress" | "paused" | "locked" | "submitted";
  startedAt?: string;
  automaticResults?: boolean;
  resultsPublished?: boolean;
  individualDurationMinutes?: number | null;
  deadlineAt?: string | null;
  problems?: { userStatus?: string | null }[];
}

const tookPart = (contest: StudentContestTarget) =>
  (!!contest.hasJoined || !!contest.canParticipate) &&
  ((contest.examStatus ?? "not_started") !== "not_started" || !!contest.startedAt);

export const isIndividualJudging = (contest: StudentContestTarget) =>
  !!contest.individualDurationMinutes && contest.examStatus === "submitted" &&
  !!contest.problems?.some(({ userStatus }) => isSubmissionInProgress(userStatus));

export const studentScoreReady = (contest: StudentContestTarget) =>
  contest.individualDurationMinutes
    ? contest.examStatus === "submitted" && !isIndividualJudging(contest)
    : !!contest.resultsPublished;

export const canOpenStudentReport = (contest: StudentContestTarget): boolean =>
  studentScoreReady(contest) && tookPart(contest);

export function resolveContestStudentStatus(contest: StudentContestTarget, nowMs: number): StudentExamStatus {
  if (contest.individualDurationMinutes) {
    if (isIndividualJudging(contest)) return "judging";
    if (contest.examStatus === "submitted") return "submitted";
    if (contest.endTime && nowMs >= Date.parse(candidateEnd({ ...contest, endTime: contest.endTime }))) {
      return contest.startedAt || contest.deadlineAt ? "collecting" : "closed";
    }
  }
  const status = resolveStudentExamStatus({
    startMs: contest.startTime ? Date.parse(contest.startTime) : Number.NaN,
    endMs: contest.endTime ? Date.parse(contest.endTime) : Number.NaN,
    nowMs,
    submitted: contest.examStatus === "submitted",
    resultsPublished: !!contest.resultsPublished,
    participated: tookPart(contest),
  });
  if (status === "unpublished" && contest.automaticResults && !contest.individualDurationMinutes) {
    if (!tookPart(contest)) return "absent";
    return contest.examStatus === "submitted" ? "judging" : "collecting";
  }
  return status === "running" && contest.examStatus === "locked" ? "locked" : status;
}
