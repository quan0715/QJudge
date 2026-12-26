import type { ExamQuestionType } from "@/core/entities/contest.entity";

/**
 * Static fallback labels (used in non-React contexts or before i18n is ready).
 */
export const QUESTION_TYPE_LABELS: Record<ExamQuestionType, string> = {
  true_false: "是非題",
  single_choice: "單選題",
  multiple_choice: "多選題",
  short_answer: "簡答題",
  essay: "問答題",
};
