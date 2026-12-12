import type {
  ContestProblemSummary,
  ExamQuestion,
} from "@/core/entities/contest.entity";

/** 統一的考試項目：程式題 or 紙筆題 */
export type ExamItem =
  | { kind: "coding"; data: ContestProblemSummary }
  | { kind: "question"; data: ExamQuestion };
