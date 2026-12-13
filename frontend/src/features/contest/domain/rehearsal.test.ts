import { expect, it } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { rehearsalContest, rehearsalSeat } from "./rehearsal";

const source = {
  status: "draft", resultsPublished: true, startTime: "2030-10-01T09:00:00Z", endTime: "2030-10-01T10:30:00Z",
  attendanceCheckEnabled: true, problems: [], examStatus: "submitted",
} as unknown as ContestDetail;

it("uses the original window on entry and a fresh, isolated clock on each trial", () => {
  const landing = rehearsalContest(source, null, null);
  expect(landing.startTime).toBe(source.startTime);
  expect(landing.attendanceStatus?.canCheckIn).toBe(true);
  expect(landing.resultsPublished).toBe(false);
  expect(rehearsalContest(source, null, "check_in").attendanceStatus?.canStartExam).toBe(true);
  const start = Date.parse("2026-01-01T10:00:00Z");
  const timed = rehearsalContest(source, start, null);
  expect(Date.parse(timed.endTime) - start).toBe(90 * 60_000);
  const selfPaced = rehearsalContest({ ...source, individualDurationMinutes: 45 }, start, null);
  expect(Date.parse(selfPaced.deadlineAt!) - start).toBe(45 * 60_000);
  expect(source.examStatus).toBe("submitted");
});

it("never puts roster identifiers into the example seat", () => {
  expect(rehearsalSeat({ version: 1, grid: [[false, 0, null], ["121", "", "456"]] })).toEqual({
    row: 2, column: 1, grid: [[false, 0, null], ["", "", ""]],
  });
  expect(rehearsalSeat({ version: 1, grid: [[false, null, 0]] })).toBeNull();
});
