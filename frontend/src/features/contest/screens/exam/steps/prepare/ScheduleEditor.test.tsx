import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ScheduleEditor } from "./ScheduleEditor";

const setup = (overrides: Partial<Parameters<typeof ScheduleEditor>[0]> = {}) => {
  const props = {
    startInput: "2026-10-27T13:20", endInput: "2026-10-27T16:20", invalid: false,
    open: true, onOpen: vi.fn(), onChange: vi.fn(), onWindow: vi.fn(), onQuick: vi.fn(), ...overrides,
  };
  return { props, ...render(<ScheduleEditor {...props} />) };
};

it("reads the window as one big span, and opens on it", () => {
  const { props } = setup({ open: false, duration: "3 小時" });
  const summary = screen.getByRole("button", { name: /13:20.*16:20/ });
  expect(summary).toHaveAttribute("aria-expanded", "false");
  expect(summary).toHaveTextContent("3 小時");
  expect(screen.queryByRole("slider")).toBeNull();
  fireEvent.click(summary);
  expect(props.onOpen).toHaveBeenCalled();
});

it("moves the whole window to another day of the week, keeping its hours", () => {
  const { props } = setup();
  const days = screen.getByRole("group", { name: "日期" });
  expect(within(days).getByRole("button", { pressed: true })).toHaveAccessibleName(/10月27日/);
  fireEvent.click(within(days).getByRole("button", { name: /10月29日/ }));
  expect(props.onWindow).toHaveBeenCalledWith("2026-10-29T13:20", "2026-10-29T16:20");
});

it("pages the strip a week at a time", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "下一週" }));
  expect(within(screen.getByRole("group", { name: "日期" })).getByRole("button", { name: /11月3日/ })).toBeInTheDocument();
});

it("stretches either end of the block in five-minute steps, never past the other", () => {
  const { props } = setup({ startInput: "2026-10-27T13:20", endInput: "2026-10-27T13:30" });
  const start = screen.getByRole("slider", { name: "開始時間" });
  const end = screen.getByRole("slider", { name: "結束時間" });
  expect(start).toHaveAttribute("aria-valuetext", "13:20");
  fireEvent.keyDown(start, { key: "ArrowUp" });
  expect(props.onChange).toHaveBeenLastCalledWith("startTime", "2026-10-27T13:15");
  fireEvent.keyDown(end, { key: "PageDown" });
  expect(props.onChange).toHaveBeenLastCalledWith("endTime", "2026-10-27T14:30");
  fireEvent.keyDown(start, { key: "ArrowDown" });
  fireEvent.keyDown(start, { key: "ArrowDown" });
  expect(props.onChange).toHaveBeenLastCalledWith("startTime", "2026-10-27T13:25");
});

it("starts an unset window on the picked day at nine for ninety minutes", () => {
  const { props } = setup({ startInput: "", endInput: "" });
  expect(screen.getByRole("button", { name: /未設定/ })).toBeInTheDocument();
  expect(screen.queryByRole("slider")).toBeNull();
  const today = new Date();
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  fireEvent.click(within(screen.getByRole("group", { name: "日期" })).getByRole("button", { name: new RegExp(`${today.getMonth() + 1}月${today.getDate()}日`) }));
  expect(props.onWindow).toHaveBeenCalledWith(day + "T09:00", day + "T10:30");
});

it("marks an end before the start", () => {
  setup({ startInput: "2026-10-27T16:20", endInput: "2026-10-27T13:20", invalid: true });
  expect(screen.getByText("結束時間必須晚於開始時間")).toBeVisible();
});

it("sets the length from the quick durations", () => {
  const { props } = setup();
  fireEvent.click(screen.getByRole("button", { name: "90 分鐘" }));
  expect(props.onQuick).toHaveBeenCalledWith(90);
});
