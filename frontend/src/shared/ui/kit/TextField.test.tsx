import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TextArea, TextInput } from "./TextField";

it("labels the input and reports typing", () => {
  const onChange = vi.fn();
  render(<TextInput label="教室名稱" value="" onChange={onChange} placeholder="例：資料結構" />);
  const input = screen.getByRole("textbox", { name: "教室名稱" });
  fireEvent.change(input, { target: { value: "演算法" } });
  expect(onChange).toHaveBeenCalledOnce();
  expect(input).not.toHaveAttribute("aria-invalid");
});

it("keeps a hidden label as the accessible name", () => {
  render(<TextInput label="搜尋成員" hideLabel type="search" value="" onChange={() => {}} />);
  expect(screen.getByRole("searchbox", { name: "搜尋成員" })).toBeInTheDocument();
});

it("ties an error to the field", () => {
  render(<TextInput label="名稱" error="請輸入名稱" value="" onChange={() => {}} />);
  const input = screen.getByRole("textbox", { name: "名稱" });
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("請輸入名稱");
  expect(screen.getByRole("alert")).toHaveTextContent("請輸入名稱");
});

it("renders a labelled multi-line area", () => {
  const onChange = vi.fn();
  render(<TextArea label="描述" rows={4} value="" onChange={onChange} />);
  const area = screen.getByRole("textbox", { name: "描述" });
  expect(area.tagName).toBe("TEXTAREA");
  expect(area).toHaveAttribute("rows", "4");
  fireEvent.change(area, { target: { value: "課程簡介" } });
  expect(onChange).toHaveBeenCalledOnce();
});

it("keeps hints and caller validation when errors appear and clear", () => {
  function fields(error?: string) {
    const props = { error, "aria-describedby": "hint", "aria-invalid": "grammar" } as const;
    return (
      <>
        <p id="hint">提示</p>
        <TextInput {...props} label="名稱" />
        <TextArea {...props} label="描述" />
      </>
    );
  }
  const { rerender } = render(fields("錯誤"));
  const controls = screen.getAllByRole("textbox");
  expect(new Set(controls.map((control) => control.id)).size).toBe(2);
  for (const control of controls) {
    expect(control).toHaveAccessibleDescription("提示 錯誤");
    expect(control).toHaveAttribute("aria-invalid", "true");
  }
  rerender(fields());
  for (const control of controls) {
    expect(control).toHaveAccessibleDescription("提示");
    expect(control).toHaveAttribute("aria-invalid", "grammar");
  }
});
