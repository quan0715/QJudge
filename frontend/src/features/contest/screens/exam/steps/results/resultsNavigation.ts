/** Grading workbench query for one paper answer, the same parameters the old matrix used. */
export function paperCellSearch(questionId: string, studentId: string): string {
  return new URLSearchParams({ grading_mode: "manual", grading_question: questionId, grading_student: studentId }).toString();
}

/** The coding grade step lists submissions; this narrows it to one student. */
export function codingStudentSearch(studentId: string): string {
  return new URLSearchParams({ grading_student: studentId }).toString();
}
