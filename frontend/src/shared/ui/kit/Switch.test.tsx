import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Switch } from "./Switch";

it("toggles aria-checked and calls onChange", () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <Switch checked={false} onChange={onChange} label="QR 簽到" />,
  );

  const control = screen.getByRole("switch", { name: "QR 簽到" });
  expect(control).toHaveAttribute("aria-checked", "false");
  fireEvent.click(control);
  expect(onChange).toHaveBeenCalledWith(true);

  rerender(<Switch checked onChange={onChange} label="QR 簽到" />);
  expect(control).toHaveAttribute("aria-checked", "true");
  fireEvent.click(control);
  expect(onChange).toHaveBeenCalledWith(false);
});

it("does not trigger onChange when disabled", () => {
  const onChange = vi.fn();
  render(<Switch checked={false} onChange={onChange} disabled label="停用開關" />);

  const control = screen.getByRole("switch", { name: "停用開關" });
  expect(control).toBeDisabled();
  fireEvent.click(control);
  expect(onChange).not.toHaveBeenCalled();
});
