import type { ContestStatus } from "@/core/entities/contest.entity";

/** An exam this close to its start gets a ticking countdown; further away it only names the start. */
export const COUNTDOWN_WINDOW_MS = 24 * 60 * 60 * 1000;

export type ExamClockState =
  | { kind: "draft" }
  | { kind: "scheduled" }
  | { kind: "countdown"; remainingMs: number }
  | { kind: "running"; remainingMs: number; elapsed: number }
  | { kind: "ended" };

export function examClockState(status: ContestStatus, startMs: number, endMs: number, nowMs: number): ExamClockState {
  if (status === "draft") return { kind: "draft" };
  if (nowMs >= endMs) return { kind: "ended" };
  if (nowMs < startMs) {
    const remainingMs = startMs - nowMs;
    return remainingMs <= COUNTDOWN_WINDOW_MS ? { kind: "countdown", remainingMs } : { kind: "scheduled" };
  }
  const span = Math.max(1, endMs - startMs);
  return { kind: "running", remainingMs: endMs - nowMs, elapsed: (nowMs - startMs) / span };
}

/** Time left as hh:mm:ss, counting whole seconds down. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** A moment as a 24-hour hh:mm, for the ends of the exam window. */
export function formatClockTime(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
