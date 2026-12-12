import { roundScore } from "@/shared/utils/scoreFormat";
import type { GradingAnswerRow } from "../gradingTypes";

/** Scores read as plain numbers in the workbench: 12, 3.5, 2.75. */
export const compactScore = (value: number) => String(roundScore(value));
import { correctOptionIndexes, selectedOptionIndexes } from "../objectiveRegrade";
import type { WorkbenchStudentRow } from "./workbenchRowModel";

export function computeQuestionStats(rows: readonly WorkbenchStudentRow[]) {
  return { graded: rows.filter((row) => row.total !== null).length, total: rows.length };
}

export interface OptionCount {
  label: string;
  count: number;
  correct: boolean;
}

export function countOptions(rows: readonly GradingAnswerRow[]): OptionCount[] {
  const first = rows[0];
  if (!first) return [];
  const labels =
    first.questionType === "true_false"
      ? ["是", "否"]
      : (first.questionOptions ?? []).map((_, index) => String.fromCharCode(65 + index));
  const correct = new Set(correctOptionIndexes(first));
  const counts = labels.map(() => 0);
  for (const row of rows) {
    for (const index of selectedOptionIndexes(row)) {
      if (index < counts.length) counts[index] += 1;
    }
  }
  return labels.map((label, index) => ({ label, count: counts[index], correct: correct.has(index) }));
}
