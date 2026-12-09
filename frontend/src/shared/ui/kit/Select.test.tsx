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
