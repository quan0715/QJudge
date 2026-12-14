import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { WordChoices } from "./WordChoices";

const options = [{ label: "一小時", value: 60 }, { label: "自訂", value: "custom" }] as const;

it("reports only changes and keeps the original value type", () => {
  const onChange = vi.fn();
  render(<WordChoices label="長度" options={options} value="custom" onChange={onChange} />);
  const current = screen.getByRole("button", { pressed: true });
  expect(current).toHaveTextContent("自訂");
  fireEvent.click(current);
  fireEvent.click(screen.getByRole("button", { name: "一小時" }));
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith(60);
});

it("supports a disabled group with no selection", () => {
  const onChange = vi.fn();
  render(<WordChoices label="長度" options={options} value={null} disabled onChange={onChange} />);
  expect(screen.getByRole("group", { name: "長度" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { pressed: true })).toBeNull();
  for (const button of screen.getAllByRole("button")) {
    expect(button).toBeDisabled();
    fireEvent.click(button);
  }
  expect(onChange).not.toHaveBeenCalled();
});
