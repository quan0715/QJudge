import { describe, expect, it } from "vitest";
import {
  canOpenStudentReport,
  resolveContestStudentStatus,
  resolveStudentExamStatus,
  STUDENT_EXAM_STATUS_TONE,
} from "./studentExamStatus";

const start = Date.parse("2026-12-10T09:00:00Z");
const end = Date.parse("2026-12-10T12:00:00Z");
const base = { startMs: start, endMs: end, submitted: false, resultsPublished: false, participated: true };

describe("resolveStudentExamStatus", () => {
  it("is upcoming before the start", () => {
    expect(resolveStudentExamStatus({ ...base, nowMs: start - 1 })).toBe("upcoming");
  });

  it("is running during the exam until the student hands in", () => {
    expect(resolveStudentExamStatus({ ...base, nowMs: start + 1 })).toBe("running");
    expect(resolveStudentExamStatus({ ...base, nowMs: start + 1, submitted: true })).toBe("submitted");
  });

  it("waits for results after the end", () => {
    expect(resolveStudentExamStatus({ ...base, nowMs: end, submitted: true })).toBe("unpublished");
  });

  it("is published after the end, or absent for a student who did not take part", () => {
    const after = { ...base, nowMs: end + 1, resultsPublished: true };
    expect(resolveStudentExamStatus(after)).toBe("published");
    expect(resolveStudentExamStatus({ ...after, participated: false })).toBe("absent");
  });

  it("treats published results as final even before the scheduled end", () => {
    expect(resolveStudentExamStatus({ ...base, nowMs: start + 1, submitted: true, resultsPublished: true })).toBe("published");
  });

  it("falls back to upcoming when the schedule is missing", () => {
    expect(resolveStudentExamStatus({ ...base, startMs: Number.NaN, endMs: Number.NaN, nowMs: start })).toBe("upcoming");
  });

  it("marks running, handed in and published as success, the rest neutral", () => {
    expect(STUDENT_EXAM_STATUS_TONE).toEqual({
      upcoming: "neutral",
      running: "success",
      submitted: "success",
      unpublished: "neutral",
      published: "success",
      absent: "neutral",
      judging: "neutral",
      closed: "neutral",
      collecting: "neutral",
    });
  });
});

describe("contest adapters", () => {
  const contest = {
    startTime: "2026-12-10T09:00:00Z",
    endTime: "2026-12-10T12:00:00Z",
    hasJoined: true,
    examStatus: "submitted" as const,
    resultsPublished: true,
  };
  const after = Date.parse("2026-12-11T00:00:00Z");

  it("opens the report only for a student who took the published exam", () => {
    expect(canOpenStudentReport(contest)).toBe(true);
    expect(canOpenStudentReport({ ...contest, resultsPublished: false })).toBe(false);
    expect(canOpenStudentReport({ ...contest, hasJoined: false })).toBe(false);
    expect(canOpenStudentReport({ ...contest, examStatus: "not_started" })).toBe(false);
    expect(canOpenStudentReport({ ...contest, examStatus: "not_started", startedAt: "2026-12-10T09:05:00Z" })).toBe(true);
  });

  it("reads the status from the contest", () => {
    expect(resolveContestStudentStatus(contest, after)).toBe("published");
    expect(resolveContestStudentStatus({ ...contest, examStatus: "not_started" }, after)).toBe("absent");
    expect(resolveContestStudentStatus({ ...contest, resultsPublished: false }, after)).toBe("unpublished");
    expect(resolveContestStudentStatus({ ...contest, examStatus: "in_progress", resultsPublished: false }, Date.parse("2026-12-10T10:00:00Z"))).toBe("running");
  });
});
