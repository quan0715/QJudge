import { expect, it } from "vitest";
import { isGradeWorkbenchMode, resultsPage } from "./resultsPage";

it.each([
  ["mode=work", "paper_exam", "work"],
  ["grading_question=q1&grading_student=s1", "paper_exam", "work"],
  ["mode=work", "coding", "overview"],
  ["mode=submissions", "coding", "submissions"],
  ["grading_student=7", "coding", "submissions"],
  ["tab=submissions", "coding", "submissions"],
  ["mode=submissions", "paper_exam", "overview"],
  ["mode=table", "coding", "table"],
  ["", "paper_exam", "overview"],
] as const)("opens %s on a %s exam as %s", (query, type, page) => {
  expect(resultsPage(new URLSearchParams(query), type)).toBe(page);
});

it("opens the workbench from mode=work and deep links only on paper exams", () => {
  expect(isGradeWorkbenchMode(new URLSearchParams(""), "paper_exam")).toBe(false);
  expect(isGradeWorkbenchMode(new URLSearchParams("mode=work"), "paper_exam")).toBe(true);
  expect(isGradeWorkbenchMode(new URLSearchParams("grading_student=u1"), "paper_exam")).toBe(true);
  expect(isGradeWorkbenchMode(new URLSearchParams("ai_grading_question=q1"), "paper_exam")).toBe(true);
  // The AI chat keeps its own session in ai_session_id, so it alone must not open the workbench.
  expect(isGradeWorkbenchMode(new URLSearchParams("ai_session_id=s1"), "paper_exam")).toBe(false);
  expect(isGradeWorkbenchMode(new URLSearchParams("mode=work&grading_student=u1"), "coding")).toBe(false);
});
