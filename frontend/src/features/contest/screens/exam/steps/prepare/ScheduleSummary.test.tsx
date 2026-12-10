import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ScheduleSummary } from "./ScheduleSummary";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

it("reads a same-day window as two big times, with the date and length under them", () => {
  render(<ScheduleSummary startTime={at(27, 13, 20)} endTime={at(27, 16, 20)} endsInPast={false} />);
  expect(screen.getByText("13:20")).toBeVisible();
  expect(screen.getByText("16:20")).toBeVisible();
  expect(screen.getByText(/10\/27.*3 小時/)).toBeVisible();
});

it("puts each date beside its time when the window crosses days, and the length in days", () => {
  render(<ScheduleSummary startTime={at(27, 16)} endTime={at(29, 18)} endsInPast={false} />);
  expect(screen.getByText("16:00").closest("[data-endpoint]")).toHaveTextContent(/^10\/27.*16:00$/);
  expect(screen.getByText("18:00").closest("[data-endpoint]")).toHaveTextContent(/^10\/29.*18:00$/);
  expect(screen.getByText("2 天 2 小時")).toBeVisible();
});

it("says an unset window is unset", () => {
  render(<ScheduleSummary startTime="" endTime="" endsInPast={false} />);
  expect(screen.getAllByText("未設定")).toHaveLength(1);
});

it("marks an end before the start", () => {
  render(<ScheduleSummary startTime={at(27, 16)} endTime={at(27, 13)} endsInPast={false} />);
  expect(screen.getByText("16:00").closest("p")).toHaveAttribute("data-tone", "danger");
});
