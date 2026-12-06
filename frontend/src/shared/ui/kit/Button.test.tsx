import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Button } from "./Button";

it("defaults to a secondary non-submitting button", () => {
  render(<Button>儲存</Button>);
  const button = screen.getByRole("button", { name: "儲存" });
  expect(button).toHaveAttribute("type", "button");
  expect(button).toHaveAttribute("data-kind", "secondary");
});

it("does not fire clicks while disabled", () => {
  const onClick = vi.fn();
  render(<Button disabled onClick={onClick}>發布</Button>);
  fireEvent.click(screen.getByRole("button", { name: "發布" }));
  expect(onClick).not.toHaveBeenCalled();
});
