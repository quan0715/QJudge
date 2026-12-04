import { cellKey, type ResultsData, type ResultsQuestion } from "./resultsModel";

/** Grading workbench query for one paper answer, the same parameters the old matrix used. */
export function paperCellSearch(questionId: string, studentId: string): string {
  return new URLSearchParams({ grading_mode: "manual", grading_question: questionId, grading_student: studentId }).toString();
}

/** Opens a paper student at their first answer still waiting for a grade, or at the first question. */
export function paperStudentSearch(studentId: string, questions: ResultsQuestion[], cells: ResultsData["cells"]): string {
  const waiting = questions.find((question) => {
    const cell = cells.get(cellKey(question.id, studentId));
    return cell?.answered && cell.score === null;
  });
  const target = waiting ?? questions[0];
  return target ? paperCellSearch(target.id, studentId) : new URLSearchParams({ grading_mode: "manual", grading_student: studentId }).toString();
}

/** The coding grade step lists submissions; this narrows it to one student. */
export function codingStudentSearch(studentId: string): string {
  return new URLSearchParams({ grading_student: studentId }).toString();
}
