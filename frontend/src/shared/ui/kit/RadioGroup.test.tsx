import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RadioGroup } from "./RadioGroup";

const options = [
  { value: 0, label: "是" },
  { value: 1, label: "否" },
  { value: 2, label: "未開放", disabled: true },
];

it("preserves zero-based answers and only reports an enabled selection", () => {
  const onChange = vi.fn();
  render(
    <RadioGroup
      name="answer"
      label="正確答案"
      hideLabel
      value={0}
      options={options}
      onChange={onChange}
    />,
  );
  expect(screen.getByRole("group", { name: "正確答案" })).toBeVisible();
  expect(screen.getByRole("radio", { name: "是" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "未開放" })).toBeDisabled();
  fireEvent.click(screen.getByText("否"));
  expect(onChange).toHaveBeenCalledWith(1);
});

it("allows an empty selection and disables the whole group during export", () => {
  render(
    <RadioGroup
      name="export"
      label="匯出"
      description="請選擇格式"
      value={null}
      options={options}
      disabled
      onChange={vi.fn()}
    />,
  );
  expect(screen.getByRole("group", { name: "匯出" })).toHaveAccessibleDescription("請選擇格式");
  for (const radio of screen.getAllByRole("radio")) {
    expect(radio).not.toBeChecked();
    expect(radio).toBeDisabled();
  }
});

it("submits the original value and reports a numeric zero when the empty selection changes", () => {
  const onChange = vi.fn();
  const form = (value: number | null) => (
    <form aria-label="題目">
      <RadioGroup name="answer" label="選項" options={options} value={value} onChange={onChange} />
    </form>
  );
  const { rerender } = render(form(null));
  fireEvent.click(screen.getByRole("radio", { name: "是" }));
  expect(onChange).toHaveBeenCalledWith(0);
  rerender(form(0));
  const submitted = new FormData(screen.getByRole<HTMLFormElement>("form"));
  expect(submitted.get("answer")).toBe("0");
});

it("preserves external labels and distinguishes a string key from the same numeric key", () => {
  const onChange = vi.fn();
  render(
    <>
      <label htmlFor="zero">另一種格式</label>
      <RadioGroup<number | string>
        name="format"
        label="格式"
        options={[{ value: 0, label: "舊" }, { id: "zero", value: "0", label: "新" }]}
        value={0}
        onChange={onChange}
      />
    </>,
  );
  expect(screen.getByRole("radio", { name: "舊" })).toBeChecked();
  fireEvent.click(screen.getByText("另一種格式"));
  expect(onChange).toHaveBeenCalledWith("0");
});
