import { describe, expect, it } from "vitest";
import type { ContestProblemSummary, ExamQuestion } from "@/core/entities/contest.entity";
import {
  buildCodingBreakdown,
  buildCodingTiles,
  buildPaperBreakdown,
  buildPaperTiles,
  buildPrepareReadiness,
  buildPrepareSteps,
  canUnpublish,
  issueQuestions,
  parseSettingFocus,
  previewPageFor,
  previewStepOf,
  previewStepStart,
  previewStepsFor,
  changedSetting,
  plainPromptPreview,
  startCountdown,
  buildPrepareStage,
  scoreByGroup,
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

  describe("buildPrepareSteps", () => {
    const readiness = (tone: "done" | "warning" | "blocking") =>
      ({ checks: [{ key: "schedule", tone }] }) as unknown as Parameters<typeof buildPrepareSteps>[0]["readiness"];

    it.each([
      [{ questionCount: 0, issueCount: 0, readiness: readiness("blocking"), status: "draft" }, "paper"],
      [{ questionCount: 5, issueCount: 2, readiness: readiness("done"), status: "draft" }, "paper"],
      [{ questionCount: 5, issueCount: 0, readiness: readiness("blocking"), status: "draft" }, "schedule"],
      [{ questionCount: 5, issueCount: 0, readiness: readiness("warning"), status: "draft" }, "schedule"],
      [{ questionCount: 5, issueCount: 0, readiness: readiness("done"), status: "draft" }, "publish"],
      [{ questionCount: 5, issueCount: 1, readiness: readiness("done"), status: "published" }, "paper"],
      [{ questionCount: 5, issueCount: 0, readiness: readiness("done"), status: "published" }, null],
    ] as const)("marks the first unfinished step as current (%#)", (input, current) => {
      const steps = buildPrepareSteps(input);
      expect(steps.current).toBe(current);
      expect(steps.done.rules).toBe(true);
      expect(steps.done.publish).toBe(input.status !== "draft");
    });
  });

  it("startCountdown splits the time left into days, hours and minutes", () => {
    const now = Date.parse("2026-05-01T00:00:00.000Z");
    expect(startCountdown("2026-05-03T03:05:00.000Z", now)).toEqual({ days: 2, hours: 3, minutes: 5 });
    expect(startCountdown("2026-04-30T00:00:00.000Z", now)).toBeNull();
    expect(startCountdown("not a date", now)).toBeNull();
  });

  it("canUnpublish only before a published exam starts", () => {
    const now = Date.parse("2026-05-01T00:00:00.000Z");
    expect(canUnpublish("published", "2026-05-02T00:00:00.000Z", now)).toBe(true);
    expect(canUnpublish("published", "2026-04-30T00:00:00.000Z", now)).toBe(false);
    expect(canUnpublish("draft", "2026-05-02T00:00:00.000Z", now)).toBe(false);
  });
});

describe("parseSettingFocus", () => {
  it.each(["schedule", "cheat", "webcam", "attendance", "rejoin", "scoreboard", "numbering", "name", "description", "rules"])("accepts %s", (value) => {
    expect(parseSettingFocus(value)).toBe(value);
  });

  it.each([null, "", "bogus"])("ignores %s", (value) => {
    expect(parseSettingFocus(value)).toBeNull();
  });
});

describe("previewPageFor", () => {
  it.each([
    ["schedule", "home"], ["name", "home"], ["description", "home"], ["rules", "home"],
    ["cheat", "check"], ["webcam", "check"], ["attendance", "check"],
    ["rejoin", "enter"], ["numbering", "paper"],
  ] as const)("shows %s on the %s page", (focus, page) => {
    expect(previewPageFor(focus, "paper_exam")).toBe(page);
  });

  it("shows the scoreboard only where an exam has one", () => {
    expect(previewPageFor("scoreboard", "coding")).toBe("board");
    expect(previewPageFor("scoreboard", "paper_exam")).toBe("home");
  });
});

describe("changedSetting", () => {
  const before = {
    name: "期中考", description: "", rules: "", startTime: "a", endTime: "b",
    attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
    allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
  } as Parameters<typeof changedSetting>[0];

  it.each([
    [{ name: "期末考" }, "name"], [{ endTime: "c" }, "schedule"], [{ webcamRequired: false }, "webcam"],
    [{ attendancePhotoPolicy: "room_and_selfie" }, "attendance"], [{ expandQuestionNumbers: true }, "numbering"],
    [{ rules: "- x" }, "rules"], [{ scoreboardVisibleDuringContest: true }, "scoreboard"],
  ] as const)("names the setting %o changed", (change, focus) => {
    expect(changedSetting(before, { ...before, ...change })).toBe(focus);
  });

  it("names nothing when nothing changed", () => {
    expect(changedSetting(before, { ...before })).toBeNull();
  });
});

describe("preview steps", () => {
  it("groups the student pages into entering and answering", () => {
    expect(["home", "enter", "check", "paper", "board"].map((page) => previewStepOf(page as never))).toEqual(["enter", "enter", "answer", "answer", "board"]);
    expect(previewStepsFor("paper_exam")).toEqual(["enter", "answer"]);
    expect(previewStepsFor("coding")).toEqual(["enter", "answer", "board"]);
  });

  it("starts answering at the pre-exam check only when the exam has one", () => {
    expect(previewStepStart("answer", true)).toBe("check");
    expect(previewStepStart("answer", false)).toBe("paper");
    expect(previewStepStart("enter", true)).toBe("enter");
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

describe("scoreByGroup", () => {
  it("adds up each group's score in the order the groups first appear", () => {
    const tile = (group: string, score: number) => ({ id: group + score, label: "", group, score, counted: true, issues: [] });
    expect(scoreByGroup([tile("essay", 10), tile("short_answer", 4), tile("essay", 6)]))
      .toEqual([{ group: "essay", score: 16, count: 2 }, { group: "short_answer", score: 4, count: 1 }]);
  });
});
