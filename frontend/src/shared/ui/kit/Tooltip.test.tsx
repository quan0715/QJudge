import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { Button } from "./Button";
import { Tooltip } from "./Tooltip";

it("describes the existing button on focus and lets Escape dismiss it without moving focus", async () => {
  render(<Tooltip label="繳交 A 題"><Button aria-label="繳交" /></Tooltip>);
  const trigger = screen.getByRole("button", { name: "繳交" });
  trigger.focus();
  const tip = await screen.findByRole("tooltip");
  expect(trigger).toHaveAttribute("aria-describedby", tip.id);
  expect(trigger).toHaveAccessibleDescription("繳交 A 題");
  fireEvent.keyDown(trigger, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  expect(trigger).toHaveFocus();
});

it("opens on pointer hover and closes after activation", async () => {
  render(<Tooltip label="測試 B 題" side="left" delayDuration={0}><Button>測試</Button></Tooltip>);
  const trigger = screen.getByRole("button");
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.pointerMove(trigger, { pointerType: "mouse" });
  expect(await screen.findByRole("tooltip")).toHaveTextContent("測試 B 題");
  fireEvent.click(trigger);
  await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
});
