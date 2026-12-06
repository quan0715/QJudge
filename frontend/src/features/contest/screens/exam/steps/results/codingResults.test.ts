import { describe, expect, it } from "vitest";
import type { ScoreboardData, ScoreboardProblemCell, SubmissionStatus } from "@/core/entities/contest.entity";
import { buildCodingResults } from "./codingResults";
import { cellKey } from "./resultsModel";

const labels = { pending: "pending", notSubmitted: "notSubmitted" };

function cell(status: SubmissionStatus | null, score: number, tries = 1, pending = false): ScoreboardProblemCell {
  return { status, score, tries, pending, time: null, max_score: 50 };
}

const board: ScoreboardData = {
  contestId: "c",
  contestName: "Lab",
  problems: [
    { id: "p2", label: "B", problemId: "x2", title: "Second", order: 1, score: 50 },
    { id: "p1", label: "A", problemId: "x1", title: "First", order: 0, score: 50 },
  ],
  rows: [
    { userId: "u3", displayName: "Cid", solvedCount: 0, totalScore: 50, penalty: 0, rank: 3, problems: { p1: { ...cell("WA", 0, 3), submission_count: 6 }, p2: cell("AC", 50) } },
    { userId: "u1", displayName: "Amy", solvedCount: 2, totalScore: 100, penalty: 0, rank: 1, problems: { p1: cell("AC", 50), p2: cell("AC", 50) } },
    { userId: "u2", displayName: "Ben", solvedCount: 1, totalScore: 50, penalty: 0, rank: 2, problems: { p1: cell("AC", 50), p2: cell("WA", 0, 2) } },
    { userId: "u4", displayName: "Dan", solvedCount: 0, totalScore: 0, penalty: 0, rank: 4, problems: { p1: cell(null, 0, 1, true) } },
  ],
};
const data = buildCodingResults(board, labels);

describe("buildCodingResults", () => {
  it("orders problems by their contest order", () => {
    expect(data.questions.map((question) => [question.id, question.label, question.kind])).toEqual([
      ["p1", "A", "coding"],
      ["p2", "B", "coding"],
    ]);
    expect(data.questions[0]).toMatchObject({ prompt: "First", maxScore: 50, counted: true });
  });

  it("uses official ranks for equal scores", () => {
    expect(data.students.map((student) => [student.name, student.rank])).toEqual([["Amy", 1], ["Ben", 2], ["Cid", 3], ["Dan", 4]]);
  });

  it("counts final results per student, with pending apart from failures", () => {
    expect(data.questions[0].distribution).toEqual([
      { label: "AC", count: 2, correct: true },
      { label: "WA", count: 1, tone: "danger" },
      { label: "pending", count: 1, pending: true },
    ]);
  });

  it("marks slow results amber and wrong ones red, leaving the rest plain", () => {
    const statuses: SubmissionStatus[] = ["TLE", "MLE", "WA", "RE", "CE", "SE"];
    const mixed = buildCodingResults({ ...board, rows: statuses.map((status, index) => ({
      userId: "x" + index, displayName: "X" + index, solvedCount: 0, totalScore: 0, penalty: 0, rank: index + 1, problems: { p1: cell(status, 0) },
    })) }, labels);
    expect(Object.fromEntries(mixed.questions[0].distribution.map((row) => [row.label, row.tone]))).toEqual({
      TLE: "warning", MLE: "warning", WA: "danger", RE: "danger", CE: "danger", SE: undefined,
    });
  });

  it("counts a system error as a submission without assigning a judged score", () => {
    const row = { ...board.rows[0], problems: { p1: { ...cell("SE", 0, 0), submission_count: 1 } } };
    const result = buildCodingResults({ ...board, rows: [row] }, labels);
    expect(result.questions[0]).toMatchObject({ answered: 1, unanswered: 0, zero: 0, average: null });
    expect(result.cells.get(cellKey("p1", row.userId))).toMatchObject({ status: "SE", score: null, tries: 1 });
  });

  it("counts students without a submission and judged results worth zero", () => {
    expect(data.questions.map((question) => [question.label, question.unanswered, question.zero])).toEqual([["A", 0, 1], ["B", 1, 1]]);
  });

  it("averages judged submissions and leaves pending ones out", () => {
    expect(data.questions[0]).toMatchObject({ answered: 4, average: 100 / 3 });
    expect(data.questions[0].rate).toBeCloseTo(2 / 3);
  });

  it("treats a missing cell as not submitted", () => {
    expect(data.cells.get(cellKey("p2", "u4"))).toMatchObject({ answered: false, score: null });
    expect(data.questions[1].distribution.at(-1)).toEqual({ label: "notSubmitted", count: 1 });
  });

  it("keeps the result and submission count on each cell", () => {
    expect(data.cells.get(cellKey("p1", "u3"))).toEqual({ score: 0, max: 50, status: "WA", tries: 6, pending: false, answered: true });
    expect(data.cells.get(cellKey("p1", "u4"))).toMatchObject({ pending: true, answered: true });
  });

  it("keeps solved count, penalty and submissions for the standings", () => {
    expect(data.students.find((s) => s.id === "u3")).toMatchObject({ solved: 0, penalty: 0, submissions: 7 });
    expect(data.students.find((s) => s.id === "u1")).toMatchObject({ solved: 2, submissions: 2 });
  });

  it("counts no submissions for a student with no cells", () => {
    const lone = buildCodingResults({ ...board, rows: [{ ...board.rows[0], userId: "u9", problems: {} }] }, labels);
    expect(lone.students[0]).toMatchObject({ submissions: 0 });
  });

  it("handles a contest with no rows", () => {
    const empty = buildCodingResults({ ...board, rows: [] }, labels);
    expect(empty.students).toEqual([]);
    expect(empty.questions[0]).toMatchObject({ answered: 0, average: null, distribution: [] });
  });
});
