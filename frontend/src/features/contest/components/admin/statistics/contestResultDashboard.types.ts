import type { ContestType, ExamQuestionType } from "@/core/entities/contest.entity";

type DashboardQuestionKind = "coding" | ExamQuestionType;

export interface ContestResultDashboard {
  contest: {
    id: string;
    name: string;
    course: string;
    contestType: ContestType;
    participantCount: number;
    completedCount: number;
    resultsPublished: boolean;
  };
  summary: {
    averageScore: number;
    medianScore: number;
    maxTotalScore: number;
  };
  scoreDistribution: Array<{
    rangeLabel: string;
    count: number;
  }>;
  questions: DashboardQuestionSummary[];
  details: Record<string, DashboardQuestionDetail>;
}

export interface DashboardQuestionSummary {
  questionId: string;
  questionLabel?: string;
  order: number;
  title: string;
  kind: DashboardQuestionKind;
  maxScore: number;
  answerCount: number;
  missingCount: number;
  averageScore: number;
  scoreRate: number;
  zeroRate: number;
  fullRate: number;
  status: "stable" | "attention" | "grading";
  objectiveStats?: {
    correctRate: number;
  };
  subjectiveStats?: {
    gradedCount: number;
    pendingCount: number;
    gradingRate: number;
  };
}

interface DashboardQuestionDetailBase {
  questionId: string;
  kind: DashboardQuestionKind;
  scoreBands: Array<{ label: string; count: number }>;
  responses: Array<{
    participantId: number;
    username: string;
    displayName: string;
    score: number | null;
    gradedAt: string | null;
    feedback: string;
    answer: unknown;
  }>;
}

export type DashboardQuestionDetail =
  | (DashboardQuestionDetailBase & {
      kind: "single_choice" | "multiple_choice" | "true_false";
      optionDistribution: Array<{
        label: string;
        count: number;
        percent: number;
        isCorrect: boolean;
        participants: Array<{
          participantId: number;
          username: string;
          displayName: string;
        }>;
      }>;
      omittedCount: number;
      omittedParticipants?: Array<{
        participantId: number;
        username: string;
        displayName: string;
      }>;
    })
  | (DashboardQuestionDetailBase & {
      kind: "short_answer" | "essay";
      gradingProgress: { graded: number; total: number };
    })
  | (DashboardQuestionDetailBase & {
      kind: "coding";
      statusDistribution: Array<{ status: string; count: number }>;
      avgSubmissions: number;
      medianFirstAcMinutes: number | null;
      commonFailures: Array<{ status: string; count: number }>;
    });
