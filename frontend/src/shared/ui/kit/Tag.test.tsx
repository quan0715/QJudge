import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Tag } from "./Tag";

it("exposes its tone", () => {
  render(<Tag tone="warning">待批改</Tag>);
  expect(screen.getByText("待批改")).toHaveAttribute("data-tone", "warning");
});

it("can be dismissed and keeps the full label on hover", () => {
  const onDismiss = vi.fn();
  render(<Tag title="資工一甲 / 期中考" onDismiss={onDismiss} dismissLabel="移除">資工一甲 / 期中考</Tag>);
  expect(screen.getByText("資工一甲 / 期中考")).toHaveAttribute("title", "資工一甲 / 期中考");
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
