import type {
  AttendancePhotoPolicy,
  ContestStatus,
} from "@/core/entities/contest.entity";

export interface ContestUpdatePayload {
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
  resultsPublished?: boolean;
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
}
