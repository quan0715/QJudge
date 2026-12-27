import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FilterPopover } from "./FilterPopover";

it("keeps reset, confirmation and dismissal separate", async () => {
  const onReset = vi.fn();
  const onDone = vi.fn();
  render(
    <FilterPopover triggerLabel="篩選題目" hasActiveFilters onReset={onReset} onDone={onDone} doneLabel="套用">
      <input aria-label="題目" />
    </FilterPopover>,
  );
  const trigger = screen.getByRole("button", { name: "篩選題目" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "篩選題目" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(onDone).not.toHaveBeenCalled();
  expect(onReset).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "套用" }));
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: /重設|Reset|filter.reset/ }));
  expect(onReset).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});
