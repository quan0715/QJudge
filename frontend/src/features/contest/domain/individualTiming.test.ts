import { expect, it } from "vitest";
import { candidateEnd, shiftMinutes } from "./individualTiming";

it("uses the last start before entry, and the original personal cutoff on resume", () => {
  const exam = { endTime: "2026-12-11T12:00:00.000Z", individualDurationMinutes: 120 };
  expect(candidateEnd(exam)).toBe("2026-12-11T10:00:00.000Z");
  expect(candidateEnd({ ...exam, deadlineAt: "2026-12-11T11:50:00Z" })).toBe("2026-12-11T11:50:00Z");
  expect(candidateEnd({ ...exam, startedAt: "2026-12-11T09:50:00Z" })).toBe("2026-12-11T11:50:00.000Z");
  expect(shiftMinutes(candidateEnd(exam), 120)).toBe(exam.endTime);
  expect(candidateEnd({ endTime: exam.endTime })).toBe(exam.endTime);
  expect(candidateEnd({ ...exam, endTime: "" })).toBe("");
});
