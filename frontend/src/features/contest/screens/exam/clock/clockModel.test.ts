import { describe, expect, it } from "vitest";
import { examClockState, formatCountdown } from "./clockModel";

const start = Date.parse("2026-12-08T09:00:00Z");
const end = Date.parse("2026-12-08T11:00:00Z");
const HOUR = 3_600_000;

describe("examClockState", () => {
  it("counts down to an exam that starts within a day", () => {
    expect(examClockState("published", start, end, start - 90_000)).toMatchObject({ kind: "countdown", remainingMs: 90_000 });
  });

  it("only names the start of an exam further away than a day", () => {
    expect(examClockState("published", start, end, start - 25 * HOUR)).toMatchObject({ kind: "scheduled" });
  });

  it("tracks the time left and how much of the exam has passed while it runs", () => {
    expect(examClockState("published", start, end, start + HOUR / 2)).toEqual({ kind: "running", remainingMs: 1.5 * HOUR, elapsed: 0.25 });
  });

  it("turns into the plain state once the exam ends, and for drafts", () => {
    expect(examClockState("published", start, end, end)).toMatchObject({ kind: "ended" });
    expect(examClockState("draft", start, end, start + 1)).toMatchObject({ kind: "draft" });
  });
});

describe("formatCountdown", () => {
  it("reads hours, minutes and seconds", () => {
    expect(formatCountdown(HOUR + 2 * 60_000 + 3_000)).toBe("01:02:03");
    expect(formatCountdown(59_400)).toBe("00:00:59");
  });
});
