import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ToolbarSegment, ToolbarSpacer } from "./FlushToolbar";
import { PanelBar, PanelBarMeta, PanelBarTitle } from "./PanelBar";

it("names the panel with a heading and keeps its actions as plain buttons", () => {
  const onClose = vi.fn();
  render(
    <PanelBar>
      <PanelBarTitle id="panel-title">調整考試時段</PanelBarTitle>
      <PanelBarMeta>已儲存</PanelBarMeta>
      <ToolbarSpacer />
      <ToolbarSegment square aria-label="關閉" onClick={onClose}>×</ToolbarSegment>
    </PanelBar>,
  );
  expect(screen.getByRole("banner")).toContainElement(screen.getByRole("heading", { level: 2, name: "調整考試時段" }));
  expect(screen.getByRole("heading", { name: "調整考試時段" })).toHaveAttribute("id", "panel-title");
  expect(screen.getByText("已儲存")).toBeInTheDocument();
  const close = screen.getByRole("button", { name: "關閉" });
  expect(close).toHaveAttribute("type", "button");
  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledOnce();
});
