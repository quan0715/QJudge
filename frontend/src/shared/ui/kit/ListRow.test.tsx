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
  const row = screen.getByRole("button", { name: /六月.*12.*期中考.*10:00.*12\/50/ });
  expect(row).toHaveTextContent("12/50");
  fireEvent.click(row);
  expect(open).toHaveBeenCalledOnce();
});

it("keeps interactive trailing buttons independent of row open click", () => {
  const open = vi.fn();
  const enter = vi.fn();
  render(
    <ListRow
      month="十二月"
      day="4"
      title="期末考"
      trailing={<button type="button" onClick={enter}>進入考試</button>}
      trailingInteractive
      highlight
      onOpen={open}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "進入考試" }));
  expect(enter).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /期末考/ }));
  expect(open).toHaveBeenCalledOnce();
});

it("renders SectionHeader with count and live accent outside the heading text", () => {
  render(<SectionHeader accent="live" count={3}>進行中</SectionHeader>);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("進行中");
  expect(screen.getByText("3")).toBeInTheDocument();
});
