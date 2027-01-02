import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Calendar } from "./Calendar";

const renderCalendar = (props: Partial<Parameters<typeof Calendar>[0]> = {}) => {
  const onChange = vi.fn();
  render(<Calendar label="開始日期" locale="zh-TW" previousLabel="上個月" nextLabel="下個月" value="2026-10-27" onChange={onChange} {...props} />);
  return onChange;
};

it("shows the month of the chosen day with that day picked", () => {
  renderCalendar();
  const grid = screen.getByRole("grid", { name: "開始日期" });
  expect(screen.getByText("2026年10月")).toBeVisible();
  expect(within(grid).getByRole("button", { name: /10月27日/ })).toHaveAttribute("aria-pressed", "true");
  expect(within(grid).getAllByRole("button", { pressed: true })).toHaveLength(1);
});

it("picks a day as a plain date", () => {
  const onChange = renderCalendar();
  fireEvent.click(screen.getByRole("button", { name: /10月3日/ }));
  expect(onChange).toHaveBeenCalledWith("2026-10-03");
});

it("moves between months without changing the pick", () => {
  const onChange = renderCalendar();
  fireEvent.click(screen.getByRole("button", { name: "下個月" }));
  expect(screen.getByText("2026年11月")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "上個月" }));
  fireEvent.click(screen.getByRole("button", { name: "上個月" }));
  expect(screen.getByText("2026年9月")).toBeVisible();
  expect(onChange).not.toHaveBeenCalled();
});

it("marks the days inside a range", () => {
  renderCalendar({ rangeStart: "2026-10-27", rangeEnd: "2026-10-29" });
  expect(screen.getByRole("button", { name: /10月28日/ })).toHaveAttribute("data-in-range");
  expect(screen.getByRole("button", { name: /10月30日/ })).not.toHaveAttribute("data-in-range");
});

it("moves focus back to today when no day has been picked", ({ onTestFinished }) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => { vi.useRealTimers(); });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const onChange = renderCalendar({ value: null });
  expect(screen.getByText("2027年1月")).toBeVisible();
  const first = screen.getByRole("button", { name: /1月1日/ });
  const today = screen.getByRole("button", { name: /1月2日/ });
  act(() => first.focus());
  fireEvent.keyDown(first, { key: "ArrowRight" });
  expect(today).toHaveFocus();
  expect(today).toHaveAttribute("tabindex", "0");
  expect(first).toHaveAttribute("tabindex", "-1");
  const days = within(screen.getByRole("grid")).getAllByRole("button");
  expect(days.filter((day) => day.tabIndex === 0)).toEqual([today]);
  fireEvent.keyDown(today, { key: "ArrowRight" });
  const third = screen.getByRole("button", { name: /1月3日/ });
  expect(third).toHaveFocus();
  expect(days.filter((day) => day.tabIndex === 0)).toEqual([third]);
  expect(onChange).not.toHaveBeenCalled();
});

it("moves the tab stop with focus and keeps the pick when walking across months", () => {
  const onChange = renderCalendar();
  const last = screen.getByRole("button", { name: /10月31日/ });
  const selected = screen.getByRole("button", { pressed: true });
  act(() => selected.focus());
  fireEvent.keyDown(selected, { key: "End" });
  expect(last).toHaveFocus();
  expect(last).toHaveAttribute("tabindex", "0");
  expect(screen.getByRole("button", { pressed: true })).toHaveAttribute("tabindex", "-1");
  fireEvent.keyDown(last, { key: "ArrowRight" });
  const first = screen.getByRole("button", { name: /11月1日/ });
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, { key: "ArrowLeft" });
  expect(screen.getByRole("button", { name: /10月31日/ })).toHaveFocus();
  expect(screen.getByRole("button", { pressed: true })).toHaveAccessibleName(/10月27日/);
  expect(onChange).not.toHaveBeenCalled();
});

it("keeps the days before its earliest day out of reach", () => {
  const onChange = renderCalendar({ min: "2026-10-28" });
  expect(screen.getByRole("button", { name: /10月27日/ })).toBeDisabled();
  const earliest = screen.getByRole("button", { name: /10月28日/ });
  expect(earliest).toBeEnabled();
  expect(earliest).toHaveAttribute("tabindex", "0");
  act(() => earliest.focus());
  fireEvent.keyDown(earliest, { key: "ArrowUp" });
  expect(earliest).toHaveFocus();
  expect(earliest).toHaveAttribute("tabindex", "0");
  fireEvent.keyDown(earliest, { key: "ArrowDown" });
  const nextWeek = screen.getByRole("button", { name: /11月4日/ });
  expect(nextWeek).toHaveFocus();
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.keyDown(nextWeek, { key: "ArrowUp" });
  fireEvent.click(screen.getByRole("button", { name: /10月28日/ }));
  expect(onChange).toHaveBeenCalledWith("2026-10-28");
});

it("clamps month and year jumps to the last available day without committing a date", () => {
  const onChange = renderCalendar({ value: "2028-01-31" });
  const start = screen.getByRole("button", { pressed: true });
  act(() => start.focus());
  fireEvent.keyDown(start, { key: "PageDown" });
  const leapDay = screen.getByRole("button", { name: /2月29日/ });
  expect(leapDay).toHaveFocus();
  fireEvent.keyDown(leapDay, { key: "PageDown", shiftKey: true });
  expect(screen.getByText("2029年2月")).toBeVisible();
  expect(screen.getByRole("button", { name: /2月28日/ })).toHaveFocus();
  expect(onChange).not.toHaveBeenCalled();
});

it("reflects a new controlled date and skips unavailable days when walking", () => {
  const props = {
    label: "考試日期", locale: "zh-TW", previousLabel: "上個月", nextLabel: "下個月",
    onChange: vi.fn(), isDateDisabled: (date: string) => date === "2027-01-02",
  };
  const { rerender } = render(<Calendar {...props} value="2026-12-31" />);
  rerender(<Calendar {...props} value="2027-01-01" />);
  const start = screen.getByRole("button", { pressed: true });
  expect(start).toHaveAccessibleName(/1月1日/);
  expect(start).toHaveAttribute("tabindex", "0");
  act(() => start.focus());
  fireEvent.keyDown(start, { key: "ArrowRight" });
  expect(screen.getByRole("button", { name: /1月3日/ })).toHaveFocus();
  expect(props.onChange).not.toHaveBeenCalled();
});
