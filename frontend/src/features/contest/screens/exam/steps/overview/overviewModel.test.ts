import { describe, expect, it } from "vitest";
import { currentEntry, stepEntry, countAttempts, entryStep } from "./overviewModel";

describe("countAttempts", () => {
  it("groups paused and locked students with those still answering", () => {
    expect(countAttempts([
      { examStatus: "submitted" }, { examStatus: "in_progress" }, { examStatus: "paused" },
      { examStatus: "locked" }, { examStatus: "not_started" }, { examStatus: "submitted" },
    ])).toEqual({ submitted: 2, active: 3, notStarted: 1 });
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

describe("stepEntry", () => {
  it("files setting questions and publishing under preparation", () => {
    expect(["compose", "publish", "proctor", "grade", "results"].map((step) => stepEntry(step as never)))
      .toEqual(["prepare", "prepare", "proctor", "grade", "results"]);
  });
});
