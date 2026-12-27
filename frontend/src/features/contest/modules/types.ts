import type { ContestDetail } from "@/core/entities/contest.entity";

export interface ExamStepProps {
  contestId: string;
  contest: ContestDetail | null;
}

export type ContestExportTarget =
  | "exam-question"
  | "exam-answer"
  | "coding-pdf"
  | "coding-markdown"
  | "results-csv";

export interface ContestTypeModule {
  getAnsweringEntryPath: (
    contestId: string,
    contest?: Partial<Pick<ContestDetail, "boundClassroomId" | "problems" | "individualDurationMinutes">> | null,
  ) => string;
  exportTargets: readonly ContestExportTarget[];
}
