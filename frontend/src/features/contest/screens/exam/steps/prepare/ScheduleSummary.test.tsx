import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ScheduleSummary } from "./ScheduleSummary";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

it("reads each end as its day and time, with the length under them", () => {
  render(<ScheduleSummary startTime={at(27, 13, 20)} endTime={at(27, 16, 20)} endsInPast={false} />);
  expect(screen.getByText("13:20").closest("[data-endpoint]")).toHaveTextContent(/^10\/27週二13:20$/);
  expect(screen.getByText("16:20").closest("[data-endpoint]")).toHaveTextContent(/^10\/27週二16:20$/);
  expect(screen.getByText("3 小時")).toBeVisible();
});

it("names a flexible window's ends and always shows the cutoff's day, with what to say under it", () => {
  render(<ScheduleSummary startTime={at(27, 13)} endTime={at(27, 16)} endsInPast={false}
    captions={{ start: "開放時間", end: "截止時間" }} meta="每人 60 分鐘" />);
  expect(screen.getByText("16:00").closest("[data-endpoint]")).toHaveTextContent(/^截止時間10\/27週二16:00$/);
  expect(screen.getByText("每人 60 分鐘")).toBeVisible();
  expect(screen.queryByText("3 小時")).toBeNull();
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
  expect(screen.getByText("16:00").closest("[data-tone]")).toHaveAttribute("data-tone", "danger");
});
