import type { SubmissionStatus } from "./submission.entity";

// Scoreboard Types
export interface ScoreboardProblemCell {
  submission_count?: number;
  status: SubmissionStatus | null;
  tries: number;
  time: number | null; // Minutes
  pending: boolean;
  score: number;
  max_score?: number;
}

export interface ScoreboardRow {
  anonymousName?: string;
  avatarSeed?: number;
  userId: string;
  displayName: string;
  solvedCount: number;
  totalScore: number;
  penalty: number;
  rank: number;
  problems: Record<string, ScoreboardProblemCell>;
}

export interface ScoreboardData {
  contestId: string;
  contestName: string;
  problems: Array<{
    id: string;
    label: string;
    problemId: string;
    title?: string | null;
    order: number;
    score: number;
  }>;
  rows: ScoreboardRow[];
}
