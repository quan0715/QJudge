import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Tag } from "./Tag";

it("keeps categories neutral and reserves blocks for named objects", () => {
  render(<><Tag>陣列</Tag><Tag variant="block">程式設計題庫</Tag></>);
  const category = screen.getByText("陣列");
  expect(category).toHaveAttribute("data-variant", "marker");
  expect(category).toHaveAttribute("data-tone", "neutral");
  expect(screen.getByText("程式設計題庫").closest("[data-variant]")).toHaveAttribute("data-variant", "block");
  expect(screen.getByText("程")).toHaveAttribute("aria-hidden", "true");
});

it("can be dismissed and keeps the full label on hover", () => {
  const onDismiss = vi.fn();
  render(<Tag title="資工一甲 / 期中考" onDismiss={onDismiss} dismissLabel="移除">資工一甲 / 期中考</Tag>);
  expect(screen.getByText("資工一甲 / 期中考")).toHaveAttribute("title", "資工一甲 / 期中考");
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
