/** Results' grading workbench at one paper answer, with the same parameters the old matrix used. */
export function paperCellSearch(questionId: string, studentId: string): string {
  return new URLSearchParams({ mode: "work", grading_mode: "manual", grading_question: questionId, grading_student: studentId }).toString();
}

/** Results' coding submission list, narrowed to one student. */
export function codingStudentSearch(studentId: string): string {
  return new URLSearchParams({ mode: "submissions", grading_student: studentId }).toString();
}
