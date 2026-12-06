import { describe, expect, it } from "vitest";
import {
  EXAM_PRESETS,
  addDurationToStart,
  buildStudentJourneySteps,
  computeExamDurationMinutes,
  detectExamPreset,
  fromLocalDateTimeInput,
  getExamDurationBreakdown,
  toLocalDateTimeInput,
} from "./examPublishConfig";

describe("examPublishConfig", () => {
  it("detects matching presets and falls back to custom on deviation", () => {
    expect(detectExamPreset(EXAM_PRESETS.practice)).toBe("practice");
    expect(detectExamPreset(EXAM_PRESETS.in_class)).toBe("in_class");
    expect(detectExamPreset(EXAM_PRESETS.proctored)).toBe("proctored");

    // Stale hidden photo policy does not break practice preset detection when attendance is off
    expect(
      detectExamPreset({ ...EXAM_PRESETS.practice, attendancePhotoPolicy: "room_and_selfie" }),
    ).toBe("practice");

    expect(
      detectExamPreset({ ...EXAM_PRESETS.in_class, allowMultipleJoins: true }),
    ).toBe("custom");
  });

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

  it("computes endTime from startTime or defaults to next whole hour when unset", () => {
    const withStart = addDurationToStart("2026-12-10T05:00:00.000Z", 90);
    expect(computeExamDurationMinutes(withStart.startTime, withStart.endTime)).toBe(90);

    const nowMs = Date.parse("2026-12-10T05:25:00.000Z");
    const withoutStart = addDurationToStart("", 50, nowMs);
    expect(withoutStart.startTime).toBe("2026-12-10T06:00:00.000Z");
    expect(computeExamDurationMinutes(withoutStart.startTime, withoutStart.endTime)).toBe(50);
  });

  it("builds dynamic student journey steps reflecting active toggles", () => {
    const basic = buildStudentJourneySteps({
      ...EXAM_PRESETS.practice,
      startTime: "2026-12-10T05:00:00.000Z",
      endTime: "2026-12-10T06:30:00.000Z",
    });
    expect(basic.map((s) => s.key)).toEqual(["open", "take"]);

    const strict = buildStudentJourneySteps({
      ...EXAM_PRESETS.proctored,
      attendanceCheckEnabled: true,
      attendancePhotoPolicy: "room_and_selfie",
      startTime: "2026-12-10T05:00:00.000Z",
      endTime: "2026-12-10T06:30:00.000Z",
    });
    expect(strict.map((s) => s.key)).toEqual(["open", "attendance", "proctorCheck", "take"]);
    expect(strict[1]).toEqual({ key: "attendance", photoPolicy: "room_and_selfie" });
    expect(strict[2]).toEqual({ key: "proctorCheck", webcamRequired: true });
    expect(strict[3]).toEqual({
      key: "take",
      durationMinutes: 90,
      allowMultipleJoins: false,
      scoreboardVisibleDuringContest: false,
    });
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
