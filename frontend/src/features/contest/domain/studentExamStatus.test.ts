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

  it("distinguishes a lock from running and neutral states", () => {
    expect(STUDENT_EXAM_STATUS_TONE).toEqual({
      upcoming: "neutral",
      running: "success",
      locked: "danger",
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

  it("shows a lock only while the student's exam is open", () => {
    const locked = { ...contest, examStatus: "locked" as const, resultsPublished: false };
    expect(resolveContestStudentStatus(locked, start + 1)).toBe("locked");
    expect(resolveContestStudentStatus(locked, end)).toBe("unpublished");
    expect(resolveContestStudentStatus({ ...locked, resultsPublished: true }, after)).toBe("published");
    const personal = { ...locked, individualDurationMinutes: 60, startedAt: contest.startTime };
    expect(resolveContestStudentStatus(personal, start + 1)).toBe("locked");
    expect(resolveContestStudentStatus(personal, start + 3600000)).toBe("collecting");
  });

  it("reads the status from the contest", () => {
    expect(resolveContestStudentStatus(contest, after)).toBe("published");
    expect(resolveContestStudentStatus({ ...contest, examStatus: "not_started" }, after)).toBe("absent");
    expect(resolveContestStudentStatus({ ...contest, resultsPublished: false }, after)).toBe("unpublished");
    expect(resolveContestStudentStatus({ ...contest, examStatus: "in_progress", resultsPublished: false }, Date.parse("2026-12-10T10:00:00Z"))).toBe("running");
  });
});

it("waits for the whole coding exam before opening an early finisher's report", () => {
  const exam = {
    startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString(),
    automaticResults: true, hasJoined: true, examStatus: "submitted" as const,
  };
  expect(resolveContestStudentStatus(exam, end - 1)).toBe("submitted");
  expect(resolveContestStudentStatus(exam, end)).toBe("judging");
  expect(canOpenStudentReport(exam)).toBe(false);
  expect(resolveContestStudentStatus({ ...exam, examStatus: "in_progress" }, end)).toBe("collecting");
  expect(resolveContestStudentStatus({ ...exam, examStatus: "not_started" }, end)).toBe("absent");
  expect(canOpenStudentReport({ ...exam, resultsPublished: true })).toBe(true);
  expect(canOpenStudentReport({ ...exam, individualDurationMinutes: 60 })).toBe(true);
});
