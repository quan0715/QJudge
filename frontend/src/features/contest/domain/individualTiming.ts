import type { ContestDetail } from "@/core/entities/contest.entity";

export function shiftMinutes(time: string, minutes: number): string {
  const shifted = new Date(Date.parse(time) + minutes * 60_000);
  return Number.isFinite(shifted.getTime()) ? shifted.toISOString() : "";
}

/** The stored end is the whole session's horizon, never a student's timer. */
export function candidateEnd(contest: Pick<ContestDetail, "endTime" | "individualDurationMinutes" | "deadlineAt" | "startedAt">) {
  if (!contest.individualDurationMinutes) return contest.endTime;
  if (contest.deadlineAt) return contest.deadlineAt;
  if (contest.startedAt) return shiftMinutes(contest.startedAt, contest.individualDurationMinutes);
  return shiftMinutes(contest.endTime, -contest.individualDurationMinutes);
}
