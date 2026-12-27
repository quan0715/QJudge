import type { SubmissionStatus } from "./submission.entity";
import type { Difficulty } from "./problem.entity";
import type { TranslatedQuestion } from "./questionTranslation.entity";
import type { AttendancePhotoPolicy, ContestAttendanceStatus } from "./contestAttendance.entity";

export type {
  ParticipantDashboardStatus, ParticipantDashboardTimelineItem,
  ParticipantDashboardActions, ParticipantOverviewSummary,
  ParticipantPaperQuestionDetail, ParticipantCodingProblemDetail, EventFeedItem,
  ParticipantDashboard,
} from "./contestDashboard.entity";
export type {
  IntegrityRegistrySnapshot, ContestIntegrityRun, ExamRuntimeState,
  ContestAnticheatConfig,
} from "./contestIntegrity.entity";
export type { ScoreboardProblemCell, ScoreboardRow, ScoreboardData } from "./scoreboard.entity";
export type {
  ExamQuestionType, ExamQuestionScorePolicy, ExamQuestionAnswerFormat, OpenInlineNode,
  OpenAnswerNode, OpenAnswerDocument, ExamQuestionGroup, ExamQuestion,
  ExamPaperSection, ExamPaperBlock, ExamPaper,
} from "./examPaper.entity";
export type {
  AttendancePurpose, AttendancePhotoPolicy, AttendancePhotoKind,
  AttendanceCheckInStatus, AttendanceCheckOutStatus, ContestAttendanceStatus,
} from "./contestAttendance.entity";

export type ContestStatus = "draft" | "published";
export type ContestType = "coding" | "paper_exam";
export type ContestScopeRole =
  | "platform_admin"
  | "owner"
  | "co_owner"
  | "participant"
  | "outsider"
  | "anonymous";

/** Classroom-bound rosters list everyone; only participants who started the exam count. */
export function hasStartedExam(participant: Pick<ContestParticipant, "examStatus">): boolean {
  return participant.examStatus !== "not_started";
}

export function isContestManagerScopeRole(
  role?: ContestScopeRole | null,
): boolean {
  return role === "platform_admin" || role === "owner" || role === "co_owner";
}

export interface ContestPermissions {
  canSwitchView: boolean;
  canEditContest: boolean;
  canEditAudience?: boolean;
  canPruneAudience?: boolean;
  canChangeTiming?: boolean;
  canToggleStatus: boolean;
  canDeleteContest: boolean;
  canPublishProblems: boolean;
  canViewAllSubmissions: boolean;
  canViewFullScoreboard: boolean;
}

export interface ContestProblemSummary {
  // ContestQuestionBinding.id — routing, per-contest problem identity, UI state.
  // Not valid to pass to /submissions?problem= (that filter expects CodingProblem.id).
  id: string;
  // CodingProblem.id — the id /submissions and other cross-feature APIs expect.
  problemId: string;
  label: string; // A, B, C...
  title: string;
  order?: number;
  maxScore?: number; // Contest-level score/points
  sourceBank?: {
    id: string;
    name: string;
  } | null;
  sourceQuestionId?: string | null;
  sourceMode?: "manual" | "json" | "copy" | "reference";
  userStatus?: SubmissionStatus;
  userScore?: number | null;
  submissionCount?: number;
  difficulty?: Difficulty;
}

export interface ContestParticipant {
  userId: string;
  username: string;
  email?: string;
  displayName?: string;
  accountRole?: string;
  authProvider?: string;
  connectionStatus?: "offline" | "online" | "live";
  lastCheckpointAt?: string | null;
  liveMonitoringOnline?: boolean;
  liveMonitoringSources?: Array<"screen_share" | "webcam">;
  liveMonitoringStatus?: "available" | "unavailable" | "unknown";
  score: number;
  joinedAt: string;
  checkOutState?: "missing" | "pending" | "confirmed" | "not_required";
  hasPatrolRecord?: boolean;
  patrolEventId?: string | null;
  checkInState?: "missing" | "pending" | "confirmed" | "not_required";
  // Primary state field
  examStatus: ExamStatusType;
  lockReason?: string;
  violationCount: number;
  submitReason?: string;
}

export interface Contest {
  scheduleRevision?: number;
  serverTimeOffsetMs?: number;
  id: string;
  name: string;
  description: string;
  startTime: string;
  endTime: string;
  individualDurationMinutes?: number | null;
  deadlineAt?: string | null;
  practiceAttemptId?: string | null;
  retakeId?: string | null;
  status: ContestStatus;
  seatingEnabled?: boolean;
  attendanceCheckEnabled?: boolean;
  attendanceProctorOnly?: boolean;
  attendancePatrol?: boolean;
  attendancePhotoPolicy?: AttendancePhotoPolicy;
  organizer?: string;

  // Results
  resultsPublished?: boolean;

  // User state
  /** The user has an attempt record: they checked in or started. */
  hasJoined: boolean;
  /**
   * The user may take this contest: a student member of its classroom.
   * Independent of hasJoined -- the attempt record is created by the first
   * check-in or start, there is no registration step.
   */
  canParticipate: boolean;
  currentUserRole?: ContestScopeRole;
  participantCount?: number;
}

// Explicit exam state for student participation
export type ExamStatusType =
  | "not_started"
  | "in_progress"
  | "paused"
  | "locked"
  | "submitted";

export interface ContestDetail extends Contest {
  rules?: string;
  instructionTranslation?: TranslatedQuestion;
  ownerUsername?: string;
  assignedStudentIds?: number[] | null;
  boundClassroomId?: string | null;
  boundClassroomName?: string | null;
  boundClassroomIcon?: string | null;

  // Contest type
  contestType: ContestType;

  // Cheat detection
  cheatDetectionEnabled: boolean;
  webcamRequired: boolean;
  scoreboardVisibleDuringContest: boolean;

  // Advanced settings
  allowMultipleJoins: boolean;
  expandQuestionNumbers?: boolean;

  // Results
  automaticResults?: boolean;
  resultsPublished: boolean;

  // Contest-level question edit lock
  hasExamAttempts?: boolean;

  examQuestionsCount: number;

  // User specific extended state
  hasStarted?: boolean;
  startedAt?: string;
  leftAt?: string;
  lockedAt?: string;
  lockReason?: string;
  submitReason?: string;
  examStatus?: ExamStatusType; // Primary state field

  // SSoT computed flags from backend
  isExamMonitored: boolean;
  requiresFullscreen: boolean;
  canSubmitExam: boolean;
  attendanceStatus?: ContestAttendanceStatus;

  permissions: ContestPermissions;
  problems: ContestProblemSummary[];

}

export interface ExamModeState {
  isActive: boolean;
  isLocked: boolean;
  lockReason?: string;
  startTime?: Date;
  violationCount?: number;
}

export interface ContestUpdateRequest {
  assignedStudentIds?: number[] | null;
  expectedAssignedStudentIds?: number[] | null;
  expectedScheduleRevision?: number;
  name?: string;
  description?: string;
  rules?: string;
  startTime?: string;
  endTime?: string;
  individualDurationMinutes?: number | null;
  status?: ContestStatus;
  seatingEnabled?: boolean;
  attendanceCheckEnabled?: boolean;
  attendanceProctorOnly?: boolean;
  attendancePatrol?: boolean;
  attendancePhotoPolicy?: AttendancePhotoPolicy;
  cheatDetectionEnabled?: boolean;
  webcamRequired?: boolean;
  scoreboardVisibleDuringContest?: boolean;
  allowMultipleJoins?: boolean;
  expandQuestionNumbers?: boolean;
  resultsPublished?: boolean;
}

// ============ Contest State Utilities ============

export type ContestDisplayState =
  | "draft"
  | "upcoming"
  | "running"
  | "ended";

export const getContestState = (contest: {
  status?: string;
  startTime?: string;
  endTime?: string;
  start_time?: string;
  end_time?: string;
}, nowMs: number = Date.now()): ContestDisplayState => {
  if (contest.status === "draft") {
    return "draft";
  }

  const now = nowMs;
  const startTimeValue = contest.startTime || contest.start_time || "";
  const endTimeValue = contest.endTime || contest.end_time || "";
  const startTime = new Date(startTimeValue).getTime();
  const endTime = new Date(endTimeValue).getTime();

  if (
    !startTimeValue ||
    !endTimeValue ||
    Number.isNaN(startTime) ||
    Number.isNaN(endTime)
  ) {
    return "running";
  }

  if (now < startTime) {
    return "upcoming";
  } else if (now >= startTime && now <= endTime) {
    return "running";
  } else {
    return "ended";
  }
};

export const isContestEnded = (contest: {
  endTime?: string;
  end_time?: string;
}): boolean => {
  const endTime = new Date(contest.endTime || contest.end_time || "").getTime();
  return new Date().getTime() > endTime;
};
