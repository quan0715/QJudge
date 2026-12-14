import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Select } from "./Select";

const options = [
  { value: "student", label: "學生" },
  { value: "ta", label: "助教" },
] as const;

it("shows the chosen option and reports the new value", () => {
  const onChange = vi.fn();
  render(<Select label="角色" options={options} value="student" onChange={onChange} />);
  const select = screen.getByRole("combobox", { name: "角色" });
  expect(select).toHaveValue("student");
  fireEvent.change(select, { target: { value: "ta" } });
  expect(onChange).toHaveBeenCalledWith("ta");
});

it("keeps a hidden label as the accessible name", () => {
  render(<Select label="篩選角色" hideLabel options={options} value="ta" onChange={() => {}} />);
  expect(screen.getByRole("combobox", { name: "篩選角色" })).toHaveValue("ta");
});

it("forwards the ref and associates the error with the native select", () => {
  const ref = createRef<HTMLSelectElement>();
  render(
    <>
      <p id="hint">提示</p>
      <Select ref={ref} id="role" label="角色" options={options} value="ta" onChange={vi.fn()}
        aria-describedby="hint" error="錯誤" />
    </>,
  );
  expect(ref.current).toBe(screen.getByLabelText("角色"));
  expect(ref.current).toHaveAttribute("id", "role");
  expect(ref.current).toHaveAttribute("aria-invalid", "true");
  expect(ref.current).toHaveAccessibleDescription("提示 錯誤");
});
