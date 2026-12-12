import { describe, expect, it } from "vitest";
import {
  computeExamDurationMinutes,
  fromLocalDateTimeInput,
  getExamDurationBreakdown,
  toLocalDateTimeInput,
} from "./examPublishConfig";

describe("examPublishConfig", () => {
  it("round-trips local datetime input and computes duration", () => {
    const iso = fromLocalDateTimeInput("2026-12-10T14:30");
    expect(iso).not.toBeNull();
    expect(toLocalDateTimeInput(iso)).toBe("2026-12-10T14:30");

    const start = "2026-12-10T05:00:00.000Z";
    const end = "2026-12-10T06:50:00.000Z";
    expect(computeExamDurationMinutes(start, end)).toBe(110);
    expect(computeExamDurationMinutes(end, start)).toBe(-110);
    expect(computeExamDurationMinutes("", end)).toBeNull();
  });

  it("formats duration breakdowns across minutes, hours, and days", () => {
    expect(getExamDurationBreakdown(50)).toEqual({ kind: "minutes", minutes: 50 });
    expect(getExamDurationBreakdown(60)).toEqual({ kind: "hours", hours: 1 });
    expect(getExamDurationBreakdown(90)).toEqual({ kind: "hoursMinutes", hours: 1, minutes: 30 });
    expect(getExamDurationBreakdown(120)).toEqual({ kind: "hours", hours: 2 });
    expect(getExamDurationBreakdown(2880)).toEqual({ kind: "days", days: 2 });
    expect(getExamDurationBreakdown(3000)).toEqual({ kind: "daysHours", days: 2, hours: 2 });
    expect(getExamDurationBreakdown(129959)).toEqual({ kind: "days", days: 90 });
  });
});
