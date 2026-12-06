import { describe, expect, it } from "vitest";
import { codingStudentSearch, paperCellSearch } from "./resultsNavigation";

describe("results navigation", () => {
  it("opens a paper cell like the old matrix", () => {
    expect(Object.fromEntries(new URLSearchParams(paperCellSearch("q2", "7")))).toEqual({
      grading_mode: "manual", grading_question: "q2", grading_student: "7",
    });
  });

  it("filters coding submissions by student", () => {
    expect(codingStudentSearch("u1")).toBe("grading_student=u1");
  });
});
