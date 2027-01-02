import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ScheduleEditor } from "./ScheduleEditor";

const setup = (overrides: Partial<Parameters<typeof ScheduleEditor>[0]> = {}) => {
  const props = { startInput: "2026-10-27T13:20", endInput: "2026-10-27T16:20", invalid: false, onWindow: vi.fn(), ...overrides };
  return { props, ...render(<ScheduleEditor {...props} />) };
};

const openList = (name: string) => {
  fireEvent.click(screen.getByRole("combobox", { name }));
  return screen.getByRole("listbox", { name });
};

it("shows the start date, and picks another on a calendar that moves the whole window", () => {
  const { props } = setup();
  expect(screen.getByRole("button", { name: /^開始日期/ })).toHaveTextContent("10/27");
  fireEvent.click(screen.getByRole("button", { name: /^開始日期/ }));
  fireEvent.click(within(screen.getByRole("grid", { name: "開始日期" })).getByRole("button", { name: /10月29日/ }));
  expect(props.onWindow).toHaveBeenCalledWith("2026-10-29T13:20", "2026-10-29T16:20");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("closes the calendar on Escape without picking", () => {
  const { props } = setup();
  const button = screen.getByRole("button", { name: /^開始日期/ });
  fireEvent.click(button);
  fireEvent.keyDown(button, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(props.onWindow).not.toHaveBeenCalled();
});

it("opens the month for an unset window, starting the picked day at nine for ninety minutes", () => {
  const { props } = setup({ startInput: "", endInput: "" });
  expect(screen.queryByRole("combobox", { name: "開始時間" })).toBeNull();
  expect(screen.queryByRole("grid")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "開始日期 未設定" }));
  fireEvent.click(within(screen.getByRole("grid", { name: "開始日期" })).getAllByRole("button")[2]);
  expect(props.onWindow).toHaveBeenCalledWith(expect.stringMatching(/T09:00$/), expect.stringMatching(/T10:30$/));
});

it("walks the time list with the arrow keys and picks with Enter", () => {
  const { props } = setup();
  const field = screen.getByRole("combobox", { name: "開始時間" });
  fireEvent.keyDown(field, { key: "ArrowDown" });
  expect(within(screen.getByRole("listbox", { name: "開始時間" })).getByRole("option", { name: "13:15" })).toHaveAttribute("id", field.getAttribute("aria-activedescendant"));
  fireEvent.keyDown(field, { key: "ArrowDown" });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(props.onWindow).toHaveBeenCalledWith("2026-10-27T13:30", "2026-10-27T16:30");
});

it("allows a typed cutoff when no quarter-hour remains before midnight", () => {
  const { props } = setup({ individual: true, startInput: "2026-10-27T23:50", endInput: "2026-10-27T23:58" });
  const field = screen.getByRole("combobox", { name: "截止時間" });
  fireEvent.keyDown(field, { key: "ArrowDown" });
  expect(field).not.toHaveAttribute("aria-activedescendant");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(props.onWindow).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "2359" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(props.onWindow).toHaveBeenCalledWith("2026-10-27T23:50", "2026-10-27T23:59");
});

it("picks the start from a quarter-hour list, keeping the length", () => {
  const { props } = setup();
  const list = openList("開始時間");
  expect(within(list).getByRole("option", { name: "08:15" })).toBeInTheDocument();
  fireEvent.click(within(list).getByRole("option", { name: "08:00" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T08:00", "2026-10-27T11:00");
  expect(screen.queryByRole("listbox")).toBeNull();
});

it("takes a typed start on Enter, and drops one it cannot read", async () => {
  const { props } = setup();
  const start = screen.getByRole("combobox", { name: "開始時間" });
  expect(start).toHaveValue("13:20");
  fireEvent.change(start, { target: { value: "8:5" } });
  fireEvent.keyDown(start, { key: "Enter" });
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T08:05", "2026-10-27T11:05");
  props.onWindow.mockClear();
  fireEvent.change(start, { target: { value: "25:99" } });
  fireEvent.blur(start);
  await waitFor(() => expect(start).toHaveValue("13:20"));
  expect(props.onWindow).not.toHaveBeenCalled();
});

it("sets the length with one click and reads the end from it", () => {
  const { props } = setup();
  const lengths = screen.getByRole("group", { name: "考試長度" });
  expect(within(lengths).getByRole("button", { name: "3 小時" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "結束時間" })).toHaveValue("16:20");
  fireEvent.click(within(lengths).getByRole("button", { name: "30 分" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-27T13:50");
  fireEvent.click(within(lengths).getByRole("button", { name: "1 小時" }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-27T14:20");
});

it("opens a length that is not a preset as custom, with its end time to pick", () => {
  setup({ endInput: "2026-10-27T17:00" });
  expect(within(screen.getByRole("group", { name: "考試長度" })).getByRole("button", { name: "自訂" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "結束時間" })).toHaveValue("17:00");
});

it("lists custom end times with how long each runs, past midnight into the next day", () => {
  const { props } = setup({ startInput: "2026-10-27T22:00", endInput: "2026-10-27T23:10" });
  const list = openList("結束時間");
  expect(within(list).queryByRole("option", { name: /^22:00/ })).toBeNull();
  expect(within(list).getByRole("option", { name: /^23:30.*1 小時 30 分/ })).toBeInTheDocument();
  fireEvent.click(within(list).getByRole("option", { name: /^隔天 01:00.*3 小時/ }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T22:00", "2026-10-28T01:00");
});

it("names both ends and gives the end its own day, so a sitting past midnight reads plainly", () => {
  setup({ startInput: "2026-10-27T23:00", endInput: "2026-10-28T01:00" });
  expect(screen.getByText("開始時間")).toBeVisible();
  expect(screen.getByText("結束時間")).toBeVisible();
  expect(screen.getByRole("button", { name: /^結束日期/ })).toHaveTextContent("10/28");
});

it("picks a later end date for a window over several days, keeping the end time", () => {
  const { props } = setup({ endInput: "2026-10-29T18:00" });
  expect(screen.getByRole("button", { name: /^結束日期/ })).toHaveTextContent("10/29");
  fireEvent.click(screen.getByRole("button", { name: /^結束日期/ }));
  const grid = screen.getByRole("grid", { name: "結束日期" });
  expect(within(grid).getByRole("button", { name: /10月26日/ })).toBeDisabled();
  expect(within(grid).getByRole("button", { name: /10月28日/ })).toHaveAttribute("data-in-range");
  fireEvent.click(within(grid).getByRole("button", { name: /10月30日/ }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:20", "2026-10-30T18:00");
});

it("never saves an end at or before the start", () => {
  const { props } = setup({ endInput: "2026-10-27T17:00" });
  const end = screen.getByRole("combobox", { name: "結束時間" });
  fireEvent.change(end, { target: { value: "12:00" } });
  fireEvent.keyDown(end, { key: "Enter" });
  expect(props.onWindow).not.toHaveBeenCalled();
});

it("turns a picked end into a custom length, or back into the preset it matches", () => {
  const { props, rerender } = setup({ startInput: "2026-10-27T13:00", endInput: "2026-10-27T16:00" });
  const lengths = () => screen.getByRole("group", { name: "考試長度" });
  fireEvent.click(within(openList("結束時間")).getByRole("option", { name: /^17:00/ }));
  expect(props.onWindow).toHaveBeenLastCalledWith("2026-10-27T13:00", "2026-10-27T17:00");
  rerender(<ScheduleEditor {...props} endInput="2026-10-27T17:00" />);
  expect(within(lengths()).getByRole("button", { name: "自訂" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /^結束日期/ })).toBeInTheDocument();
  fireEvent.click(within(openList("結束時間")).getByRole("option", { name: /^15:00/ }));
  rerender(<ScheduleEditor {...props} endInput="2026-10-27T15:00" />);
  expect(within(lengths()).getByRole("button", { name: "2 小時" })).toHaveAttribute("aria-pressed", "true");
});

it("opens the month for the opening day before a teacher has picked one", () => {
  const { props } = setup({ individual: true, startInput: "", endInput: "" });
  expect(screen.queryByRole("combobox", { name: "截止時間" })).toBeNull();
  expect(screen.queryByRole("grid")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "開放時間 未設定" }));
  fireEvent.click(within(screen.getByRole("grid", { name: "開放時間" })).getAllByRole("button")[10]);
  const [start, end] = props.onWindow.mock.calls[0] as [string, string];
  expect(start).toMatch(/T09:00$/);
  expect((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000).toBe(7);
});

it("warns while filling in when a flexible window leaves students no room to choose", () => {
  const { props, rerender } = setup({ individual: true, personalMinutes: 240 });
  expect(screen.getByText(/開放期間比每人作答時間還短/)).toBeVisible();
  rerender(<ScheduleEditor {...props} endInput="2026-10-27T20:00" />);
  expect(screen.queryByText(/開放期間比每人作答時間還短/)).toBeNull();
  expect(screen.getByText(/開放期間不到一天/)).toBeVisible();
  rerender(<ScheduleEditor {...props} endInput="2026-11-03T13:20" />);
  expect(screen.queryByRole("listitem")).toBeNull();
});

it("warns about a sitting longer than a day or already begun, and says plainly when the end comes first", () => {
  const { props, rerender } = setup({ endInput: "2026-10-29T16:20", checkPast: true });
  expect(screen.getByText(/考試長度超過一天/)).toBeVisible();
  expect(screen.getByText(/開始時間已經過了/)).toBeVisible();
  rerender(<ScheduleEditor {...props} endInput="2026-10-27T12:00" invalid />);
  expect(screen.getByRole("alert")).toHaveTextContent("結束時間必須晚於開始時間");
});

it("flips only the figures that change, keeping the time's text as it is", () => {
  const { props, rerender } = setup();
  rerender(<ScheduleEditor {...props} endInput="2026-10-27T17:20" />);
  const face = screen.getByRole("combobox", { name: "結束時間" }).parentElement!.querySelector("[aria-hidden]")!;
  expect(face).toHaveTextContent(/^17:20$/);
  expect([...face.querySelectorAll("[data-new]")].map((cell) => cell.getAttribute("data-old") + cell.getAttribute("data-new"))).toEqual(["67"]);
});

it("keeps a later start cutoff when changing the async opening time", async () => {
  const { props } = setup({ individual: true });
  const field = screen.getByRole("combobox", { name: "開放時間" });
  fireEvent.change(field, { target: { value: "14:00" } });
  fireEvent.blur(field);
  await waitFor(() => expect(props.onWindow).toHaveBeenCalledWith("2026-10-27T14:00", "2026-10-27T16:20"));
});

it.each([
  ["15:00", "2026-10-27T15:00", "2026-10-27T15:30"],
  ["25:99", "2026-10-27T13:20", "2026-10-27T13:50"],
])("applies a preset clicked while a typed start of %s is still committing", async (typed, from, to) => {
  const { props } = setup();
  const start = screen.getByRole("combobox", { name: "開始時間" });
  fireEvent.change(start, { target: { value: typed } });
  fireEvent.blur(start);
  fireEvent.click(screen.getByRole("button", { name: "30 分" }));
  await waitFor(() => expect(props.onWindow).toHaveBeenCalledWith(from, to));
  expect(props.onWindow).toHaveBeenCalledOnce();
});
