import { expect, it } from "vitest";
import { defaultExamStep, examStepPath, isExamStep, legacyAdminStep, retiredGradeSearch } from "./examLifecycle";

const base = {
  status: "published" as const, startMs: 1000, endMs: 2000, resultsPublished: false,
  contestType: "paper_exam" as const,
};

it.each([
  [{ ...base, status: "draft" as const }, 1500, "publish"],
  [base, 999, "publish"],
  [base, 1000, "proctor"],
  [base, 1999, "proctor"],
  [base, 2000, "results"],
  [{ ...base, resultsPublished: true }, 3000, "results"],
  [{ ...base, contestType: "coding" as const }, 3000, "results"],
] as const)("default step %#", (input, now, expected) => {
  expect(defaultExamStep(input, now)).toBe(expected);
});

it.each([
  ["panel=problem_editor", "compose"], ["panel=settings", "publish"],
  ["panel=participants", "proctor"], ["panel=clarifications", "proctor"],
  ["panel=grading", "results"], ["panel=ai-grading", "results"], ["panel=grading-workbench&workbench_mode=grade", "results"],
  ["panel=grading-workbench&workbench_mode=edit", "compose"],
  ["panel=standings", "results"], ["panel=statistics", "results"],
  ["panel=overview&tab=standings", "results"], ["panel=overview&tab=clarifications", "proctor"],
  ["panel=overview", null], ["", null],
])("legacy %s", (query, expected) => {
  expect(legacyAdminStep(new URLSearchParams(query ?? ""), "paper_exam")).toBe(expected);
});

it("preserves the two former overview drilldowns", () => {
  expect(legacyAdminStep(new URLSearchParams("panel=overview&tab=submissions"), "coding")).toBe("results");
  expect(legacyAdminStep(new URLSearchParams("panel=overview&tab=questionStats"), "paper_exam")).toBe("results");
});

it("opens coding workbench bookmarks in the editor", () => {
  expect(legacyAdminStep(new URLSearchParams("panel=grading-workbench&workbench_mode=grade"), "coding")).toBe("compose");
});

it("builds optional step paths and rejects unknown segments", () => {
  expect(examStepPath("a", "b")).toBe("/classrooms/a/contest/b/admin");
  expect(examStepPath("a", "b", "results")).toBe("/classrooms/a/contest/b/admin/results");
  expect(isExamStep("results")).toBe(true);
  expect(isExamStep("grade")).toBe(false);
  expect(isExamStep("grading")).toBe(false);
  expect(isExamStep(undefined)).toBe(false);
});

it("sends the retired grade step's views to their places under results", () => {
  expect(retiredGradeSearch(new URLSearchParams("view=appeals"), "paper_exam").toString()).toBe("mode=work");
  expect(retiredGradeSearch(new URLSearchParams("mode=work&grading_question=q1"), "paper_exam").toString()).toBe("mode=work&grading_question=q1");
  expect(retiredGradeSearch(new URLSearchParams("grading_student=7"), "coding").toString()).toBe("grading_student=7&mode=submissions");
});
