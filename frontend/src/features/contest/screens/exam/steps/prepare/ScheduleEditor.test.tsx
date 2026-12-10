import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ScheduleEditor } from "./ScheduleEditor";

const setup = (overrides: Partial<Parameters<typeof ScheduleEditor>[0]> = {}) => {
  const props = { startInput: "2026-10-27T13:20", endInput: "2026-10-27T16:20", invalid: false, onWindow: vi.fn(), ...overrides };
  return { props, ...render(<ScheduleEditor {...props} />) };
};

const pick = (field: string, day: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + field) }));
  const dialog = screen.getByRole("dialog", { name: field });
  fireEvent.click(within(within(dialog).getByRole("grid")).getByRole("button", { name: day }));
};

it("shows the start date, and picks another on a calendar that moves the whole window", () => {
  const { props } = setup();
  expect(screen.getByRole("button", { name: /^開始日期/ })).toHaveTextContent("10/27");
  expect(screen.queryByRole("dialog")).toBeNull();
  pick("開始日期", /10月29日/);
  expect(props.onWindow).toHaveBeenCalledWith("2026-10-29T13:20", "2026-10-29T16:20");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("closes the calendar on Escape without picking", () => {
  const { props } = setup();
  fireEvent.click(screen.getByRole("button", { name: /^開始日期/ }));
  fireEvent.keyDown(screen.getByRole("dialog", { name: "開始日期" }), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(props.onWindow).not.toHaveBeenCalled();
});

it("starts an unset window on the picked day at nine for ninety minutes", () => {
  const { props } = setup({ startInput: "", endInput: "" });
  expect(screen.getByRole("button", { name: /^開始日期/ })).toHaveTextContent("未設定");
  expect(screen.queryByRole("textbox", { name: "開始時間" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^開始日期/ }));
  fireEvent.click(within(screen.getByRole("grid")).getAllByRole("button")[2]);
  expect(props.onWindow).toHaveBeenCalledWith(expect.stringMatching(/T09:00$/), expect.stringMatching(/T10:30$/));
});

it("moves the start five minutes at a time, keeping the length", () => {
  const { props } = setup();
  fireEvent.click(screen.getByRole("button", { name: "開始晚 5 分鐘" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:25", "2026-10-27T16:25");
  fireEvent.click(screen.getByRole("button", { name: "開始早 5 分鐘" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:15", "2026-10-27T16:15");
});

it("takes a typed start once the teacher leaves the field, and drops one it cannot read", () => {
  const { props } = setup();
  const start = screen.getByRole("textbox", { name: "開始時間" });
  expect(start).toHaveValue("13:20");
  fireEvent.change(start, { target: { value: "8:5" } });
  fireEvent.blur(start);
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T08:05", "2026-10-27T11:05");
  props.onWindow.mockClear();
  fireEvent.change(start, { target: { value: "25:99" } });
  fireEvent.keyDown(start, { key: "Enter" });
  expect(props.onWindow).not.toHaveBeenCalled();
  expect(start).toHaveValue("13:20");
});

it("sets the end time on the same day, never at or before the start", () => {
  const { props } = setup();
  const end = screen.getByRole("textbox", { name: "結束時間" });
  expect(end).toHaveValue("16:20");
  fireEvent.change(end, { target: { value: "15:00" } });
  fireEvent.blur(end);
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-27T15:00");
  props.onWindow.mockClear();
  fireEvent.change(end, { target: { value: "12:00" } });
  fireEvent.blur(end);
  expect(props.onWindow).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /^結束日期/ })).toBeNull();
});

it("disables moving the end earlier once it is five minutes after the start", () => {
  setup({ endInput: "2026-10-27T13:25" });
  expect(screen.getByRole("button", { name: "結束早 5 分鐘" })).toBeDisabled();
});

it("adds an end date once the window crosses days, a day later at first", () => {
  const { props } = setup();
  const crosses = screen.getByRole("checkbox", { name: "跨日" });
  expect(crosses).not.toBeChecked();
  fireEvent.click(crosses);
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-28T16:20");
});

it("picks the end date on the same calendar, from the day after the start", () => {
  const { props } = setup({ endInput: "2026-10-29T18:00" });
  expect(screen.getByRole("checkbox", { name: "跨日" })).toBeChecked();
  expect(screen.getByRole("button", { name: /^結束日期/ })).toHaveTextContent("10/29");
  fireEvent.click(screen.getByRole("button", { name: /^結束日期/ }));
  const grid = within(screen.getByRole("dialog", { name: "結束日期" })).getByRole("grid");
  expect(within(grid).getByRole("button", { name: /10月27日/ })).toBeDisabled();
  expect(within(grid).getByRole("button", { name: /10月28日/ })).toHaveAttribute("data-in-range");
  fireEvent.click(within(grid).getByRole("button", { name: /10月30日/ }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-30T18:00");
});

it("brings the end back to the start day when crossing days is turned off", () => {
  const { props } = setup({ endInput: "2026-10-29T18:00" });
  fireEvent.click(screen.getByRole("checkbox", { name: "跨日" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-27T18:00");
});

it("keeps a same-day window valid when the end time would fall before the start", () => {
  const { props } = setup({ startInput: "2026-10-27T20:00", endInput: "2026-10-28T09:00" });
  fireEvent.click(screen.getByRole("checkbox", { name: "跨日" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T20:00", "2026-10-27T21:00");
});

it("closes the calendar on Escape while focus is still on the date button", () => {
  setup();
  const button = screen.getByRole("button", { name: /^開始日期/ });
  fireEvent.click(button);
  fireEvent.keyDown(button, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(button).toHaveAttribute("aria-expanded", "false");
});
