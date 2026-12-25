import type { ExamQuestionType } from "@/core/entities/contest.entity";
import i18n from "i18next";

/**
 * Static fallback labels (used in non-React contexts or before i18n is ready).
 * Prefer using the i18n-aware getters below whenever possible.
 */
export const QUESTION_TYPE_LABELS: Record<ExamQuestionType, string> = {
  true_false: "是非題",
  single_choice: "單選題",
  multiple_choice: "多選題",
  short_answer: "簡答題",
  essay: "問答題",
};

export function getQuestionTypeLabel(type: ExamQuestionType): string {
  return i18n.t(`common:questionType.label.${type}`, QUESTION_TYPE_LABELS[type]);
}
