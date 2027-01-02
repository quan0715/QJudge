import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PageHeader } from "./KitPageHeader";

it("uses the parent gutter on admin pages and keeps the title and actions accessible", () => {
  const onClick = vi.fn();
  render(
    <PageHeader
      title="使用者管理"
      meta="12 人"
      actions={<button onClick={onClick}>新增</button>}
    />,
  );
  expect(screen.getByRole("heading", { name: "使用者管理", level: 1 })).toBeVisible();
  expect(screen.getByText("12 人")).toBeVisible();
  const header = screen.getByRole("banner");
  expect(header).toHaveAttribute("data-variant", "default");
  expect(header).toHaveAttribute("data-flush");
  expect(header).not.toHaveAttribute("data-floating-actions");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));
  expect(onClick).toHaveBeenCalledOnce();
});

it("shares the compact header between reading pages and an already padded classroom", () => {
  const props = {
    title: "資料結構", leading: <span>課程</span>, actions: <button>建立考試</button>,
  };
  const { rerender } = render(<PageHeader variant="classroom" {...props} />);
  const header = screen.getByRole("banner");
  expect(header).toHaveAttribute("data-variant", "compact");
  expect(header).toHaveAttribute("data-floating-actions", "true");
  expect(header).not.toHaveAttribute("data-flush");
  expect(screen.getByText("課程")).toBeVisible();
  rerender(<PageHeader variant="classroom" {...props} flush as="h2" />);
  expect(header).toHaveAttribute("data-flush");
  expect(screen.getByRole("heading", { name: "資料結構", level: 2 })).toBeVisible();
  expect(screen.getByRole("button", { name: "建立考試" })).toBeVisible();
});
