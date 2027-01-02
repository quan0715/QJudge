import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DateTimePicker, DateTimeRangePicker } from "@/shared/ui/kit";

const calendar = { unsetLabel: "未設定", locale: "zh-TW", previousLabel: "上個月", nextLabel: "下個月" };
const labels = { ...calendar, startLabel: "從", endLabel: "到", nextDayLabel: "隔天" };

function typeTime(name: string, value: string, key = "Enter") {
  const field = screen.getByRole("combobox", { name });
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key });
}

it("edits a single local time without an exam or an end date", async () => {
  const change = vi.fn();
  render(<DateTimePicker {...calendar} label="公布" value="2026-12-14T14:30" onChange={change} />);
  typeTime("公布", "0705", "Escape");
  typeTime("公布", "24:00");
  expect(change).not.toHaveBeenCalled();
  typeTime("公布", "0705");
  expect(change).toHaveBeenCalledWith("2026-12-14T07:05");
  const date = screen.getByRole("button", { name: /^公布/ });
  fireEvent.click(date);
  fireEvent.click(within(screen.getByRole("grid")).getByRole("button", { name: /12月15日/ }));
  expect(change).toHaveBeenLastCalledWith("2026-12-15T14:30");
  await waitFor(() => expect(date).toHaveFocus());
});

it("applies the default time when the first date is chosen", () => {
  const change = vi.fn();
  render(<DateTimePicker {...calendar} label="公布" value="" defaultMinutes={495} onChange={change} />);
  const trigger = screen.getByRole("button", { name: "公布 未設定" });
  expect(trigger).toHaveTextContent("未設定");
  expect(screen.queryByRole("grid")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(trigger, { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("grid")).toBeNull();
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  fireEvent.click(within(screen.getByRole("grid")).getAllByRole("button")[3]);
  expect(change).toHaveBeenCalledWith(expect.stringMatching(/T08:15$/));
});

it("moves both ends across a year boundary and can shorten the range to the first day", () => {
  const change = vi.fn();
  render(<DateTimeRangePicker {...labels} start="2026-12-31T22:00" end="2027-01-01T01:00" onChange={change} />);
  typeTime("從", "2330");
  expect(change).toHaveBeenCalledWith("2026-12-31T23:30", "2027-01-01T02:30");
  fireEvent.click(screen.getByRole("combobox", { name: "到" }));
  fireEvent.click(screen.getByRole("option", { name: "23:15" }));
  expect(change).toHaveBeenLastCalledWith("2026-12-31T22:00", "2026-12-31T23:15");
});

it("keeps a valid cutoff and rejects a non-positive interval", () => {
  const change = vi.fn();
  render(<DateTimeRangePicker {...labels} start="2026-12-14T11:00" end="2026-12-14T16:00"
    preserve="end" onChange={change} />);
  typeTime("到", "1100");
  typeTime("到", "1045");
  expect(change).not.toHaveBeenCalled();
  typeTime("從", "1500");
  expect(change).toHaveBeenCalledWith("2026-12-14T15:00", "2026-12-14T16:00");
});

it("keeps localized date and time labels, limits and errors when the value changes", () => {
  const props = {
    ...calendar, label: "公布", dateLabel: "公布日期", timeLabel: "公布時間", onChange: vi.fn(),
    minDay: "2027-01-02", maxDay: "2027-01-03",
  };
  const { rerender } = render(<DateTimePicker {...props} value="2027-01-01T09:00" error="太早" />);
  expect(screen.getByRole("alert")).toHaveTextContent("太早");
  rerender(<DateTimePicker {...props} value="2027-01-02T12:00" readOnly />);
  expect(screen.queryByRole("alert")).toBeNull();
  const time = screen.getByRole("combobox", { name: "公布時間" });
  expect(time).toHaveValue("12:00");
  expect(time).toHaveAttribute("readonly");
  const date = screen.getByRole("button", { name: /^公布日期/ });
  fireEvent.click(date);
  expect(screen.queryByRole("grid")).toBeNull();
  rerender(<DateTimePicker {...props} value="2027-01-02T12:00" />);
  fireEvent.click(date);
  expect(screen.getByRole("button", { name: /1月1日/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /1月3日/ })).toBeEnabled();
  expect(screen.getByRole("button", { name: /1月4日/ })).toBeDisabled();
  expect(props.onChange).not.toHaveBeenCalled();
});

it("shortens a multi-day window without recreating a whole week if the old cutoff would precede the start", () => {
  const onChange = vi.fn();
  render(
    <DateTimeRangePicker
      {...labels}
      preserve="end"
      defaultDuration={7 * 24 * 60}
      start="2027-01-02T14:00"
      end="2027-01-09T09:00"
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /^到/ }));
  fireEvent.click(within(screen.getByRole("grid")).getByRole("button", { name: /1月2日/ }));
  expect(onChange).toHaveBeenCalledWith("2027-01-02T14:00", "2027-01-02T15:00");
});
