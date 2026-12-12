import { describe, expect, it } from "vitest";
import type { ContestProblemSummary, ExamQuestion } from "@/core/entities/contest.entity";
import {
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  canUnpublish,
  getPublishChecks,
  issueQuestions,
  plainPromptPreview,
  buildPrepareStage,
  formatStartLine,
  parsePrepareTab,
  tabForBlocker,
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

describe("prepare path model", () => {
  const q = (id: string, order: number, extra: Partial<ExamQuestion> = {}): ExamQuestion =>
    ({ id, questionType: "single_choice", prompt: id, options: ["A", "B"], correctAnswer: 0, score: 10, order, ...extra }) as ExamQuestion;

  it("buildPaperTiles orders by paper order and labels with the paper numbering", () => {
    const bars = buildPaperTiles([q("late", 1), q("early", 0)], []);
    expect(bars.map((bar) => [bar.id, bar.label])).toEqual([["early", "1"], ["late", "2"]]);
  });

  it("buildPaperTiles keeps excluded and zero-score questions uncounted", () => {
    const bars = buildPaperTiles([
      q("a", 0, { score: 20 }),
      q("b", 1, { score: 30, scorePolicy: "excluded" }),
      q("c", 2, { score: 0 }),
    ], []);
    expect(bars.map((bar) => bar.counted)).toEqual([true, false, false]);
  });

  it("buildPaperTiles merges both issue kinds of one question", () => {
    const bars = buildPaperTiles([q("a", 0)], [
      { questionId: "a", kind: "missingAnswer", field: "answer" },
      { questionId: "a", kind: "defaultContent", field: "prompt" },
    ]);
    expect(bars[0].issues).toEqual(["missingAnswer", "defaultContent"]);
  });

  it("issueQuestions lists one entry per question in paper order", () => {
    const bars = buildPaperTiles([q("q1", 0), q("q2", 1), q("q3", 2)], [
      { questionId: "q3", kind: "missingAnswer", field: "answer" },
      { questionId: "q1", kind: "defaultContent", field: "prompt" },
      { questionId: "q1", kind: "missingAnswer", field: "answer" },
    ]);
    expect(issueQuestions(bars)).toEqual([
      { id: "q1", label: "1", kinds: ["defaultContent", "missingAnswer"] },
      { id: "q3", label: "3", kinds: ["missingAnswer"] },
    ]);
  });

  it("buildCodingTiles groups by difficulty and labels with the problem label", () => {
    const bars = buildCodingTiles([
      { id: "p1", problemId: "1", label: "A", title: "a", difficulty: "Hard", maxScore: 30 },
      { id: "p2", problemId: "2", label: "B", title: "b", maxScore: 60 },
    ] as ContestProblemSummary[]);
    expect(bars.map((bar) => [bar.label, bar.group, bar.score])).toEqual([
      ["A", "hard", 30],
      ["B", "unset", 60],
    ]);
  });

  it("canUnpublish only before a published exam starts", () => {
    const now = Date.parse("2026-05-01T00:00:00.000Z");
    expect(canUnpublish("published", "2026-05-02T00:00:00.000Z", now)).toBe(true);
    expect(canUnpublish("published", "2026-04-30T00:00:00.000Z", now)).toBe(false);
    expect(canUnpublish("draft", "2026-05-02T00:00:00.000Z", now)).toBe(false);
  });
});

describe("buildPrepareStage", () => {
  const at = (iso: string) => Date.parse(iso);
  const base = {
    status: "draft" as const,
    startTime: "2026-05-01T01:00:00.000Z",
    endTime: "2026-05-01T04:00:00.000Z",
    questionCount: 3,
    issueCount: 0,
    canPublish: true,
    nowMs: at("2026-04-29T00:00:00.000Z"),
  };

  it("names the first thing a draft still lacks", () => {
    expect(buildPrepareStage({ ...base, questionCount: 0, canPublish: false })).toEqual({ kind: "draft", blocker: "questions", count: 0 });
    expect(buildPrepareStage({ ...base, issueCount: 2, canPublish: false })).toEqual({ kind: "draft", blocker: "issues", count: 2 });
    expect(buildPrepareStage({ ...base, canPublish: false })).toEqual({ kind: "draft", blocker: "schedule", count: 0 });
    expect(buildPrepareStage(base)).toEqual({ kind: "draft", blocker: null, count: 0 });
  });

  it("follows a published exam through its window", () => {
    const published = { ...base, status: "published" as const };
    expect(buildPrepareStage(published)).toEqual({ kind: "scheduled", left: { days: 2, hours: 1, minutes: 0 } });
    expect(buildPrepareStage({ ...published, nowMs: at("2026-05-01T02:30:00.000Z") }))
      .toEqual({ kind: "running", left: { days: 0, hours: 1, minutes: 30 } });
    expect(buildPrepareStage({ ...published, nowMs: at("2026-05-01T04:00:00.000Z") })).toEqual({ kind: "ended" });
  });
});

describe("prepare tabs", () => {
  it("reads a tab from the address and falls back to the exam settings", () => {
    expect(parsePrepareTab("publish")).toBe("publish");
    expect(parsePrepareTab("paper")).toBe("paper");
    expect(parsePrepareTab("bogus")).toBe("settings");
    expect(parsePrepareTab(null)).toBe("settings");
  });

  it("sends questions to add or fix to the paper, and a missing time to the settings", () => {
    expect(tabForBlocker("questions")).toBe("paper");
    expect(tabForBlocker("issues")).toBe("paper");
    expect(tabForBlocker("schedule")).toBe("settings");
  });
});

describe("start line", () => {
  it("reads the start as date, weekday and time, or empty when unset", () => {
    const start = new Date(2026, 11, 16, 15, 58).toISOString();
    expect(formatStartLine(start, "zh-TW")).toBe("12/16（週三）15:58");
    expect(formatStartLine("", "zh-TW")).toBe("");
  });
});

describe("publish confirmation checks", () => {
  const start = "2026-12-12T00:00:00.000Z";
  const end = "2026-12-12T00:00:00.001Z";
  const paper = { contestType: "paper_exam" as const, examQuestionsCount: 2, problems: [] };
  it("accepts a positive window and rejects a missing, equal or reversed endpoint", () => {
    expect(getPublishChecks(paper, start, end)).toEqual({ validSchedule: true, hasQuestions: true });
    for (const [from, to] of [["", end], [start, ""], [start, start], [end, start]]) {
      expect(getPublishChecks(paper, from, to).validSchedule).toBe(false);
    }
  });
  it("uses the coding problem list for a coding exam and the paper count for a paper exam", () => {
    expect(getPublishChecks({ ...paper, contestType: "coding" }, start, end).hasQuestions).toBe(false);
    expect(getPublishChecks({ ...paper, examQuestionsCount: 0 }, start, end).hasQuestions).toBe(false);
  });
});

it("keeps a flexible exam open for existing students after entry closes", () => {
  const stage = (time: string) => buildPrepareStage({
    status: "published", startTime: "2030-05-01T09:00Z", endTime: "2030-05-01T17:00Z",
    individualMinutes: 3, questionCount: 1, issueCount: 0, canPublish: true,
    nowMs: Date.parse("2030-05-01T" + time + "Z"),
  }).kind;
  expect(["16:59", "17:00", "17:02", "17:03"].map(stage)).toEqual(["open", "entryClosed", "entryClosed", "ended"]);
});
