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
