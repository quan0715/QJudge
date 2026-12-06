import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Switcher } from "./Switcher";

const items = [{ id: "c1", label: "期中考", current: true }, { id: "c2", label: "期末考" }];

it("selects an item by ID", () => {
  const onSelect = vi.fn();
  render(<Switcher label="期中考" items={items} onSelect={onSelect} />);
  fireEvent.pointerDown(screen.getByRole("button"), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("menuitem", { name: "期末考" }));
  expect(onSelect).toHaveBeenCalledWith("c2");
});

it("returns keyboard focus to the trigger when dismissed", async () => {
  const onSelect = vi.fn();
  render(<Switcher label="期中考" items={items} onSelect={onSelect} />);
  const trigger = screen.getByRole("button", { name: "期中考" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const current = screen.getByRole("menuitem", { name: "期中考" });
  expect(current).toHaveAttribute("aria-current", "true");
  fireEvent.keyDown(current, { key: "Escape" });
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole("menu")).toBeNull();
  expect(onSelect).not.toHaveBeenCalled();
});

it("keeps action items apart from the list behind a separator", () => {
  render(<Switcher label="期中考" items={[...items, { id: "new", label: "建立", action: true }]} onSelect={vi.fn()} />);
  fireEvent.pointerDown(screen.getByRole("button"), { button: 0, ctrlKey: false });
  const menu = screen.getByRole("menu");
  const children = [...menu.querySelectorAll("[role=menuitem], [role=separator]")].map((node) => node.getAttribute("role") === "separator" ? "|" : node.textContent);
  expect(children).toEqual(["期中考", "期末考", "|", "建立"]);
});
