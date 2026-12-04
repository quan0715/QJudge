import { describe, expect, it } from "vitest";
import { cellKey, type ResultsCell, type ResultsQuestion } from "./resultsModel";
import { codingStudentSearch, paperCellSearch, paperStudentSearch } from "./resultsNavigation";

const question = (id: string): ResultsQuestion => ({
  id, label: id, kind: "essay", prompt: "", maxScore: 4, counted: true, answered: 0, average: null, rate: null, distribution: [],
});
const questions = [question("q1"), question("q2"), question("q3")];
const cells = new Map<string, ResultsCell>([
  [cellKey("q1", "2"), { score: 4, max: 4, answered: true }],
  [cellKey("q2", "2"), { score: null, max: 4, answered: false }],
  [cellKey("q3", "2"), { score: null, max: 4, answered: true }],
  [cellKey("q1", "1"), { score: 4, max: 4, answered: true }],
]);

describe("results navigation", () => {
  it("opens a paper student at the first ungraded question", () => {
    const params = new URLSearchParams(paperStudentSearch("2", questions, cells));
    expect(Object.fromEntries(params)).toEqual({ grading_mode: "manual", grading_question: "q3", grading_student: "2" });
  });

  it("falls back to the first question when everything is graded", () => {
    expect(new URLSearchParams(paperStudentSearch("1", questions, cells)).get("grading_question")).toBe("q1");
  });

  it("opens a paper cell like the old matrix", () => {
    expect(Object.fromEntries(new URLSearchParams(paperCellSearch("q2", "7")))).toEqual({
      grading_mode: "manual", grading_question: "q2", grading_student: "7",
    });
  });

  it("filters coding submissions by student", () => {
    expect(codingStudentSearch("u1")).toBe("grading_student=u1");
  });
});
