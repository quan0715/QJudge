import { describe, expect, it } from "vitest";
import { codingStudentSearch, paperCellSearch } from "./resultsNavigation";

describe("results navigation", () => {
  it("opens a paper cell in the results workbench, like the old matrix", () => {
    expect(Object.fromEntries(new URLSearchParams(paperCellSearch("q2", "7")))).toEqual({
      mode: "work", grading_mode: "manual", grading_question: "q2", grading_student: "7",
    });
  });

  it("filters the results submission list by student", () => {
    expect(codingStudentSearch("u1")).toBe("mode=submissions&grading_student=u1");
  });
});
