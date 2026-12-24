import { useMemo } from "react";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { isScored, needsAttention, sortStudents, type ResultsData, type ResultsQuestion } from "./resultsModel";

export const DASH = "—";

/** The student chart's legend: each grade band and the name it goes by, low to high. */
export const GRADE_LEGEND = [["low", "examWorkspace.results.gradeLow"], ["mid", "examWorkspace.results.gradeMid"],
  ["pass", "examWorkspace.results.gradePass"], ["high", "examWorkspace.results.gradeHigh"]] as const;

/** Tone of a question's mark: no score, below the attention line, or on the blue ramp. */
export function questionTone(question: ResultsQuestion) {
  if (!isScored(question)) return "none";
  return needsAttention(question.rate) ? "attention" : "ramp";
}

export const ratePercent = (question: ResultsQuestion) => isScored(question) ? Math.round((question.rate as number) * 100) + "%" : DASH;

/** Students highest first, with the order the drawer steps through. */
export function useStudentOrder(data: ResultsData) {
  return useMemo(() => {
    const students = sortStudents(data.students);
    return { students, order: students.map((student) => student.id) };
  }, [data.students]);
}

export const totalText = (total: number | null) => total === null ? DASH : formatScoreCompact(total);
