import { avatarCharacters } from "@popcornt/ui";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PortraitPicker } from "./PortraitPicker";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "g100" }),
}));

it("uses circular options and only recognizes the local preset URLs", () => {
  const change = vi.fn();
  const props = { label: "Portraits", onChange: change };
  const view = render(<PortraitPicker {...props} value="https://example.org/avatars/dog.svg" />);
  const group = screen.getByRole("radiogroup", { name: "Portraits" });
  expect(group).toHaveAttribute("data-shape", "circle");
  expect(screen.getAllByRole("radio")).toHaveLength(avatarCharacters.length);
  expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  fireEvent.click(screen.getByDisplayValue("dog"));
  expect(change).toHaveBeenCalledWith(window.location.origin + "/avatars/dog.svg");
  view.rerender(<PortraitPicker {...props} value="/avatars/dog.svg?v=2" disabled />);
  expect(screen.getByDisplayValue("dog")).toBeChecked();
  for (const option of screen.getAllByRole("radio")) expect(option).toBeDisabled();
});

it("lets new users clear a selection without submitting the form", () => {
  const clear = vi.fn();
  render(<PortraitPicker label="Portraits" value="/avatars/dog.svg" onChange={vi.fn()} onClear={clear} />);
  const button = screen.getByRole("button");
  expect(button).toHaveAttribute("type", "button");
  fireEvent.click(button);
  expect(clear).toHaveBeenCalledOnce();
});
