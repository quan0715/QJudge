import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamClock } from "./StudentExamSidebar";
vi.mock("./ExamMonitoringIndicator", () => ({ ExamMonitoringIndicator: () => null }));
vi.mock("../../contexts/ContestContext", () => ({ useContest: () => ({ runtime: { refresh: vi.fn() } }) }));
const NOW = Date.parse("2026-01-01T01:00:00Z");
const exam = (endsInMs: number) =>
  ({ id: "x", examStatus: "in_progress", startTime: "2026-01-01T00:00:00Z", endTime: new Date(NOW + endsInMs).toISOString() }) as ContestDetail;
const HOUR = 3600_000;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());
function show(contest: ContestDetail, variant: "widget" | "sidebar") {
  render(<ExamClock contest={contest} preview={false} variant={variant} />);
  act(() => void vi.advanceTimersByTime(10));
}

it("shows the remaining fraction in a ring without visible digits", () => {
  show(exam(3 * HOUR), "widget");
  const timer = screen.getByRole("timer", { name: "剩餘時間 03:00:00" });
  expect(timer.textContent).toBe("");
  expect(timer.querySelector("circle[pathLength]")).toHaveAttribute("stroke-dashoffset", "25");
});
it("stops the countdown animation and empties the ring at the deadline", () => {
  show(exam(1000), "widget");
  const timer = screen.getByRole("timer");
  expect(timer.querySelector("svg")).toHaveAttribute("data-running");
  act(() => void vi.advanceTimersByTime(1000));
  expect(timer.querySelector("svg")).not.toHaveAttribute("data-running");
  expect(timer.querySelector("circle[pathLength]")).toHaveAttribute("stroke-dashoffset", "100");
});
it("rail widget: reveals the precise countdown on keyboard focus", () => {
  show(exam(12 * 60_000 + 30_000), "widget");
  act(() => screen.getByRole("timer").focus());
  expect(screen.getByRole("tooltip")).toHaveTextContent("00:12:30");
});
it("rail widget: once over it stops at zero", () => {
  show(exam(-1000), "widget");
  const timer = screen.getByRole("timer", { name: "剩餘時間 已結束" });
  expect(timer.textContent).toBe("");
});
it("expanded sidebar: the countdown as text with a progress bar of what is left", () => {
  show(exam(3 * HOUR), "sidebar");
  expect(screen.getByText("03:00:00")).toBeVisible();
  const bar = screen.getByRole("progressbar", { name: "剩餘時間" });
  expect(bar).toHaveAttribute("aria-valuenow", "75");
});

it("uses the personal time limit and server offset for the countdown and progress", () => {
  show({ ...exam(8 * HOUR), individualDurationMinutes: 60, deadlineAt: new Date(NOW + 16 * 60000).toISOString(), serverTimeOffsetMs: 60000 }, "sidebar");
  expect(screen.getByText("00:15:00")).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
});

it("does not count down the entry window in a teacher preview", () => {
  render(<ExamClock contest={{ ...exam(8 * HOUR), individualDurationMinutes: 45 }} preview variant="sidebar" />);
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.getByText("限時 45 分鐘")).toBeVisible();
});
