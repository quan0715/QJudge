import { fireEvent, render, screen, within } from "@testing-library/react";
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

it("opens on the current month when nothing is picked, and lets arrows walk the days", () => {
  const onChange = renderCalendar({ value: null });
  const today = new Date();
  expect(screen.getByText(`${today.getFullYear()}年${today.getMonth() + 1}月`)).toBeVisible();
  const first = screen.getByRole("button", { name: new RegExp(`${today.getMonth() + 1}月1日`) });
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowRight" });
  expect(document.activeElement).toHaveAccessibleName(new RegExp(`${today.getMonth() + 1}月2日`));
  expect(onChange).not.toHaveBeenCalled();
});

it("keeps the days before its earliest day out of reach", () => {
  const onChange = renderCalendar({ min: "2026-10-28" });
  expect(screen.getByRole("button", { name: /10月27日/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /10月28日/ })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: /10月28日/ }));
  expect(onChange).toHaveBeenCalledWith("2026-10-28");
});
