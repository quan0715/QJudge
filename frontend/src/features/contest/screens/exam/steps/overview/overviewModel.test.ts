import { describe, expect, it } from "vitest";
import { cellKey, type ResultsCell, type ResultsData, type ResultsQuestion } from "../results/resultsModel";
import { currentEntry, examWindow, stepEntry, countAttempts, entryStep, passSummary, stackQuestions } from "./overviewModel";

const question = (id: string, maxScore = 10): ResultsQuestion => ({
  id, label: id, kind: "short_answer", prompt: "", maxScore, counted: true, answered: 0,
  average: null, rate: 0.5, unanswered: 0, zero: 0, distribution: [],
});
const student = (id: string) => ({ id, name: id, rank: null, total: null });

describe("countAttempts", () => {
  it("groups paused and locked students with those still answering", () => {
    expect(countAttempts([
      { examStatus: "submitted" }, { examStatus: "in_progress" }, { examStatus: "paused" },
      { examStatus: "locked" }, { examStatus: "not_started" }, { examStatus: "submitted" },
    ])).toEqual({ submitted: 2, active: 3, notStarted: 1 });
  });
});

describe("stackQuestions", () => {
  it("splits each question's students into full, partial, zero, ungraded and blank", () => {
    const cells = new Map<string, ResultsCell>([
      [cellKey("q1", "a"), { score: 10, max: 10, answered: true }],
      [cellKey("q1", "b"), { score: 4, max: 10, answered: true }],
      [cellKey("q1", "c"), { score: 0, max: 10, answered: true }],
      [cellKey("q1", "d"), { score: null, max: 10, answered: true, pending: true }],
      [cellKey("q1", "e"), { score: 0, max: 10, answered: false }],
    ]);
    const data: ResultsData = { questions: [question("q1")], students: ["a", "b", "c", "d", "e", "f"].map(student), cells };
    expect(stackQuestions(data)).toEqual([
      { id: "q1", label: "q1", rate: 0.5, full: 1, partial: 1, zero: 1, pending: 1, unanswered: 2, total: 6 },
    ]);
  });

  it("leaves the rate off questions that do not count", () => {
    const data: ResultsData = { questions: [{ ...question("q1"), counted: false }], students: [], cells: new Map() };
    expect(stackQuestions(data)[0].rate).toBeNull();
  });
});

describe("passSummary", () => {
  it("counts totals at or above 60% of the full mark", () => {
    expect(passSummary([60, 59.5, 100, 20], 100)).toEqual({ passed: 2, total: 4, rate: 0.5 });
  });

  it("has no rate before anyone has a total", () => {
    expect(passSummary([], 100)).toEqual({ passed: 0, total: 0, rate: null });
  });
});

describe("currentEntry", () => {
  const start = Date.parse("2026-12-10T09:00:00Z");
  const end = Date.parse("2026-12-10T11:00:00Z");
  const base = { status: "published" as const, startMs: start, endMs: end, resultsPublished: false, autoGraded: false, grading: null };

  it("is preparation while the exam is a draft", () => {
    expect(currentEntry({ ...base, status: "draft" }, start - 1)).toBe("prepare");
  });

  it("is proctoring from publishing until the exam ends", () => {
    expect(currentEntry(base, start - 1)).toBe("proctor");
    expect(currentEntry(base, start + 30 * 60_000)).toBe("proctor");
  });

  it("stays on grading until every answer is graded", () => {
    expect(currentEntry({ ...base, grading: { graded: 6, pending: 2 } }, end + 1)).toBe("grade");
    expect(currentEntry({ ...base, grading: { graded: 8, pending: 0 } }, end + 1)).toBe("results");
  });

  it("skips grading for exams the judge grades", () => {
    expect(currentEntry({ ...base, autoGraded: true }, end + 1)).toBe("results");
  });

  it("rests on the results once they are released", () => {
    expect(currentEntry({ ...base, resultsPublished: true }, end + 1)).toBe("results");
  });
});

describe("entryStep", () => {
  it("always opens preparation on the prepare dashboard and maps remaining entries directly", () => {
    expect(entryStep("prepare", "draft")).toBe("publish");
    expect(entryStep("prepare", "published")).toBe("publish");
    expect(entryStep("proctor", "published")).toBe("proctor");
    expect(entryStep("grade", "published")).toBe("grade");
    expect(entryStep("results", "published")).toBe("results");
  });
});

describe("examWindow", () => {
  it("writes the start as numbers and drops the date from an end on the same day", () => {
    expect(examWindow("2026-10-27T13:20:00", "2026-10-27T16:20:00")).toEqual({ start: "2026/10/27 13:20", end: "16:20" });
  });

  it("keeps the date on an end that falls on another day", () => {
    expect(examWindow("2026-10-27T23:00:00", "2026-10-28T01:05:00")).toEqual({ start: "2026/10/27 23:00", end: "2026/10/28 01:05" });
  });
});

describe("stepEntry", () => {
  it("files setting questions and publishing under preparation", () => {
    expect(["compose", "publish", "proctor", "grade", "results"].map((step) => stepEntry(step as never)))
      .toEqual(["prepare", "prepare", "proctor", "grade", "results"]);
  });
});
