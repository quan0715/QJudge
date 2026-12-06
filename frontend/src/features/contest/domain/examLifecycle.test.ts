import { expect, it } from "vitest";
import { defaultExamStep, examStepPath, examStepStates, isExamStep, legacyAdminStep } from "./examLifecycle";

const base = {
  status: "published" as const, startMs: 1000, endMs: 2000, resultsPublished: false,
  contestType: "paper_exam" as const, pendingGrading: 5,
};

it.each([
  [{ ...base, status: "draft" as const }, 1500, "compose"],
  [base, 999, "publish"],
  [base, 1000, "proctor"],
  [base, 1999, "proctor"],
  [base, 2000, "grade"],
  [{ ...base, pendingGrading: 0 }, 3000, "results"],
  [{ ...base, pendingGrading: null }, 3000, "grade"],
  [{ ...base, resultsPublished: true }, 3000, "results"],
  [{ ...base, contestType: "coding" as const }, 3000, "results"],
] as const)("default step %#", (input, now, expected) => {
  expect(defaultExamStep(input, now)).toBe(expected);
});

it("shows the visited step as current while preserving progress", () => {
  expect(examStepStates("compose", "grade")).toEqual({
    compose: "current", publish: "done", proctor: "done", grade: "upcoming", results: "upcoming",
  });
});

it.each([
  ["panel=problem_editor", "compose"], ["panel=settings", "publish"],
  ["panel=participants", "proctor"], ["panel=clarifications", "proctor"],
  ["panel=grading", "grade"], ["panel=ai-grading", "grade"], ["panel=grading-workbench&workbench_mode=grade", "grade"],
  ["panel=grading-workbench&workbench_mode=edit", "compose"],
  ["panel=standings", "results"], ["panel=statistics", "results"],
  ["panel=overview&tab=standings", "results"], ["panel=overview&tab=clarifications", "proctor"],
  ["panel=overview", null], ["", null],
])("legacy %s", (query, expected) => {
  expect(legacyAdminStep(new URLSearchParams(query ?? ""), "paper_exam")).toBe(expected);
});

it("preserves the two former overview drilldowns", () => {
  expect(legacyAdminStep(new URLSearchParams("panel=overview&tab=submissions"), "coding")).toBe("grade");
  expect(legacyAdminStep(new URLSearchParams("panel=overview&tab=questionStats"), "paper_exam")).toBe("results");
});

it("opens coding workbench bookmarks in the editor", () => {
  expect(legacyAdminStep(new URLSearchParams("panel=grading-workbench&workbench_mode=grade"), "coding")).toBe("compose");
});

it("builds optional step paths and rejects unknown segments", () => {
  expect(examStepPath("a", "b")).toBe("/classrooms/a/contest/b/admin");
  expect(examStepPath("a", "b", "grade")).toBe("/classrooms/a/contest/b/admin/grade");
  expect(isExamStep("results")).toBe(true);
  expect(isExamStep("grading")).toBe(false);
  expect(isExamStep(undefined)).toBe(false);
});
