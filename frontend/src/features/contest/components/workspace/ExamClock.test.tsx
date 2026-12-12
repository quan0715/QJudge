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

it("rail widget: a ring around the hours and minutes left", () => {
  show(exam(3 * HOUR), "widget");
  const timer = screen.getByRole("timer", { name: "剩餘時間 03:00:00" });
  expect(timer.querySelector("svg")).not.toBeNull();
  expect(timer).toHaveTextContent("3:00");
});
it("rail widget: under an hour the ring reads minutes and seconds", () => {
  show(exam(12 * 60_000 + 30_000), "widget");
  expect(screen.getByRole("timer")).toHaveTextContent("12:30");
});
it("rail widget: once over it says so instead of counting", () => {
  show(exam(-1000), "widget");
  expect(screen.getByRole("timer")).toHaveTextContent("已結束");
});
it("expanded sidebar: the countdown as text with a progress bar of what is left", () => {
  show(exam(3 * HOUR), "sidebar");
  expect(screen.getByText("03:00:00")).toBeVisible();
  const bar = screen.getByRole("progressbar", { name: "剩餘時間" });
  expect(bar).toHaveAttribute("aria-valuenow", "75");
});
