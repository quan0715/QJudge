import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AppShellRailButton } from "./AppShellRail";

it("rail button reports pressed state", () => {
  const onClick = vi.fn();
  render(<AppShellRailButton label="說明" icon="?" selected onClick={onClick} />);
  const button = screen.getByRole("button", { name: "說明", pressed: true });
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});

it("keeps commands distinct from toggles and respects disabled actions", () => {
  const submit = vi.fn();
  render(<AppShellRailButton label="繳交" icon=">" primary disabled onClick={submit} />);
  const command = screen.getByRole("button", { name: "繳交" });
  expect(command).not.toHaveAttribute("aria-pressed");
  expect(command).toBeDisabled();
  fireEvent.click(command);
  expect(submit).not.toHaveBeenCalled();
});
