import type { ContestType } from "@/core/entities/contest.entity";

export type ClassroomScopeRole =
  | "platform_admin"
  | "owner"
  | "manager"
  | "member";

/** Only a classroom teacher (or a platform admin) deletes the classroom or changes member roles. */
export function isClassroomTeacherRole(role: ClassroomScopeRole | null | undefined): boolean {
  return role === "platform_admin" || role === "owner";
}

export interface Classroom {
  id: string;
  name: string;
  description: string;
  ownerUsername: string;
  memberCount: number;
  isArchived: boolean;
  currentUserRole: ClassroomScopeRole | null;
  icon: string;
  coverUrl: string;
  createdAt: string;
}

export interface ClassroomMember {
  userId: number;
  username: string;
  email: string;
  avatarUrl?: string;
  role: "student" | "ta" | "teacher";
  joinedAt: string;
}

export interface BoundContest {
  contestId: string;
  contestName: string;
  contestDescription: string;
  contestStatus: "draft" | "published";
  attendanceCheckEnabled?: boolean;
  contestType: "coding" | "paper_exam";
  contestStartTime: string;
  contestEndTime: string;
  individualDurationMinutes?: number | null;
  contestOwnerUsername: string;
  automaticResults?: boolean;
  resultsPublished?: boolean;
  participantCount: number;
  /** Submitted participants; null unless the viewer manages the classroom. */
  submittedCount: number | null;
  boundAt: string;
}

export interface ClassroomMyResult {
  contestId: string;
  submitted: boolean;
  judging?: boolean;
  /** null until grading finishes, when results are unpublished, or for an absent student. */
  score: number | null;
  maxScore: number | null;
}

export function getBoundContestTimeRange(contest: BoundContest): {
  startMs: number;
  endMs: number;
} {
  const startIso = contest.contestStartTime || contest.boundAt;
  const endIso = contest.contestEndTime || contest.boundAt;
  return {
    startMs: new Date(startIso).getTime(),
    endMs: new Date(endIso).getTime(),
  };
}

export interface ClassroomAnnouncement {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdByUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassroomDetail extends Classroom {
  inviteCode: string | null;
  inviteCodeEnabled: boolean;
  members: ClassroomMember[];
  contests: BoundContest[];
  announcements: ClassroomAnnouncement[];
  updatedAt: string;
}

export interface ClassroomGradebookContest {
  assignedStudentIds?: number[] | null;
  id: string;
  name: string;
  contestType: ContestType;
  startTime: string | null;
  maxScore: number;
}

export interface ClassroomGradebookStudent {
  userId: number;
  username: string;
  displayName: string;
  scores: Record<string, number | null>;
}

export interface ClassroomGradebook {
  contests: ClassroomGradebookContest[];
  students: ClassroomGradebookStudent[];
}
