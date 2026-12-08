import { describe, expect, it } from "vitest";
import type { ContestProblemSummary, ExamQuestion } from "@/core/entities/contest.entity";
import {
  buildCodingBreakdown,
  buildPaperBreakdown,
  buildPrepareReadiness,
  plainPromptPreview,
} from "./prepareModel";

describe("buildPrepareReadiness", () => {
  const now = Date.parse("2026-05-01T00:00:00.000Z");

  it("marks schedule, questions, and zero issues as ready for paper exams", () => {
    const readiness = buildPrepareReadiness({
      contestType: "paper_exam",
      startTime: "2026-05-01T01:00:00.000Z",
      endTime: "2026-05-01T02:30:00.000Z",
      status: "draft",
      questionCount: 5,
      issues: [],
      nowMs: now,
    });

    expect(readiness.canPublish).toBe(true);
    expect(readiness.durationMinutes).toBe(90);
    expect(readiness.endsInPast).toBe(false);
    expect(readiness.readyCount).toBe(3);
    expect(readiness.totalCount).toBe(3);
    expect(readiness.checks.map((c) => [c.key, c.tone])).toEqual([
      ["schedule", "done"],
      ["questions", "done"],
      ["issues", "done"],
    ]);
  });

  it("flags blocking schedule when start/end are invalid and warning when issues remain", () => {
    const readiness = buildPrepareReadiness({
      contestType: "paper_exam",
      startTime: "2026-05-02T01:00:00.000Z",
      endTime: "2026-05-01T01:00:00.000Z",
      status: "draft",
      questionCount: 3,
      issues: [
        { questionId: "q2", kind: "missingAnswer", field: "answer" },
        { questionId: "q3", kind: "defaultContent", field: "prompt" },
      ],
      nowMs: now,
    });

    expect(readiness.canPublish).toBe(false);
    expect(readiness.readyCount).toBe(1);
    expect(readiness.totalCount).toBe(3);
    expect(readiness.checks).toEqual([
      { key: "schedule", tone: "blocking" },
      { key: "questions", tone: "done", count: 3 },
      { key: "issues", tone: "warning", count: 2, firstIssueQuestionId: "q2" },
    ]);
  });

  it("flags past-end draft warning without blocking publish", () => {
    const readiness = buildPrepareReadiness({
      contestType: "coding",
      startTime: "2026-04-01T01:00:00.000Z",
      endTime: "2026-04-01T03:00:00.000Z",
      status: "draft",
      questionCount: 0,
      issues: null,
      nowMs: now,
    });

    expect(readiness.canPublish).toBe(true);
    expect(readiness.endsInPast).toBe(true);
    expect(readiness.readyCount).toBe(0);
    expect(readiness.totalCount).toBe(2);
  });
});

describe("buildPaperBreakdown", () => {
  it("groups questions in fixed type order and excludes excluded scorePolicy from total", () => {
    const questions = [
      { id: "1", questionType: "essay", score: 20 },
      { id: "2", questionType: "single_choice", score: 5 },
      { id: "3", questionType: "single_choice", score: 5 },
      { id: "4", questionType: "short_answer", score: 10, scorePolicy: "excluded" },
    ] as ExamQuestion[];

    expect(buildPaperBreakdown(questions)).toEqual({
      parts: [
        { key: "single_choice", count: 2 },
        { key: "short_answer", count: 1 },
        { key: "essay", count: 1 },
      ],
      count: 4,
      totalScore: 30,
    });
  });
});

describe("buildCodingBreakdown", () => {
  it("groups problems by difficulty and sums maxScore", () => {
    const problems = [
      { id: "p1", difficulty: "hard", maxScore: 100 },
      { id: "p2", difficulty: "easy", maxScore: 50 },
      { id: "p3", difficulty: "easy", maxScore: 50 },
      { id: "p4", maxScore: 100 },
    ] as ContestProblemSummary[];

    expect(buildCodingBreakdown(problems)).toEqual({
      parts: [
        { key: "easy", count: 2 },
        { key: "hard", count: 1 },
        { key: "unset", count: 1 },
      ],
      count: 4,
      totalScore: 300,
    });
  });
});

describe("plainPromptPreview", () => {
  it("strips markdown/HTML formatting and truncates long prompts", () => {
    expect(
      plainPromptPreview("## **Hello** `world` [link](https://example.com) <em>test</em>"),
    ).toBe("Hello world link test");
    expect(plainPromptPreview("a".repeat(80), 10)).toBe("aaaaaaaaa…");
  });
});
