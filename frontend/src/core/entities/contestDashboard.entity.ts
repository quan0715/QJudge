import type { SubmissionStatus } from "./submission.entity";
import type { ContestType, ContestParticipant } from "./contest.entity";
import type { ExamQuestionType } from "./examPaper.entity";

export interface ParticipantDashboardStatus {
  code: string;
  label: string;
  color: string;
}

export interface ParticipantDashboardTimelineItem {
  id: string;
  source: "exam_event" | "activity";
  eventType: string;
  timestamp: string;
  message: string;
  metadata: Record<string, unknown>;
}

export interface ParticipantDashboardActions {
  canDownloadReport: boolean;
  canEditStatus: boolean;
  canUnlock: boolean;
  canReopenExam: boolean;
  retakeAttemptId?: string | null;
  canViewEvidence: boolean;
  canOpenGrading: boolean;
}

export interface ParticipantOverviewSummary {
  totalScore: number;
  maxScore: number;
  solved?: number;
  totalProblems?: number;
  rank?: number | null;
  totalParticipants?: number;
  effectiveSubmissions?: number;
  acceptedSubmissions?: number;
  acceptedRate?: number;
  correctRate?: number;
  gradedCount?: number;
  totalQuestions?: number;
}

export interface ParticipantPaperQuestionDetail {
  questionLabel?: string;
  questionId: string;
  index: number;
  questionType: ExamQuestionType;
  prompt: string;
  options: string[];
  correctAnswer: unknown;
  explanation: string;
  answer: Record<string, unknown>;
  score: number | null;
  maxScore: number;
  feedback: string;
  gradedByUsername: string | null;
  gradedAt: string | null;
  isCorrect: boolean | null;
  status: ParticipantDashboardStatus;
  scorePolicy?: string;
}

export interface ParticipantCodingProblemDetail {
  problemId: string;
  label: string;
  title: string;
  difficulty?: string | null;
  status?: string | null;
  score: number;
  maxScore: number;
  tries: number;
  time?: number | null;
  bestSubmission: {
    id: string;
    status: SubmissionStatus;
    score: number;
    language: string;
    createdAt: string;
  } | null;
}

export interface EventFeedItem {
  incidentKey: string;
  eventId?: string;
  eventType: string;
  priority: number;
  category: string;
  penalized: boolean;
  firstAt: string;
  lastAt: string;
  count: number;
  hasEvidence: boolean;
  summary: string;
  source: "exam_event" | "activity";
  userName?: string;
  userId?: string;
  metadata?: Record<string, unknown>;
}

export interface ParticipantDashboard {
  contestType: ContestType;
  participant: ContestParticipant & {
    startedAt?: string;
    leftAt?: string;
    lockedAt?: string;
  };
  overview: ParticipantOverviewSummary;
  report:
    | { questionDetails: ParticipantPaperQuestionDetail[] }
    | { problemDetails: ParticipantCodingProblemDetail[] };
  timeline: ParticipantDashboardTimelineItem[];
  eventFeed: EventFeedItem[];
  actions: ParticipantDashboardActions;
}
