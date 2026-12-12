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
