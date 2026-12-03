import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";
import { ListRow } from "./ListRow";
import { PageHeader } from "./KitPageHeader";
import { SectionHeader } from "./SectionHeader";

it("opens an exam from the named row and exposes the page and group headings", () => {
  const open = vi.fn();
  render(
    <AppShell topBar={<nav aria-label="教室" />}>
      <PageHeader title="生物學" meta="115 上" actions={<button>建立考試</button>} />
      <SectionHeader>進行中</SectionHeader>
      <ListRow month="六月" day="12" title="期中考" meta="10:00" trailing="12/50" highlight onOpen={open} />
    </AppShell>,
  );
  expect(screen.getByRole("navigation", { name: "教室" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: "生物學" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 2, name: "進行中" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "建立考試" })).toBeInTheDocument();
  const row = screen.getByRole("button", { name: "期中考" });
  expect(row).toHaveTextContent("12/50");
  fireEvent.click(row);
  expect(open).toHaveBeenCalledOnce();
});
