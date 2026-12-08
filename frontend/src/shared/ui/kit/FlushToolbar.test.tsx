import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { FlushToolbar, ToolbarBrand, ToolbarSearch, ToolbarSegment } from "./FlushToolbar";
import { LifecycleStep } from "./LifecycleStep";

function Location() {
  return <output>{useLocation().pathname}</output>;
}

it("marks only the selected segment as current and navigates to another segment", () => {
  render(
    <MemoryRouter initialEntries={["/exams"]}>
      <FlushToolbar label="教室">
        <ToolbarSegment to="/exams" selected>考試</ToolbarSegment>
        <ToolbarSegment to="/members">成員</ToolbarSegment>
      </FlushToolbar>
      <Location />
    </MemoryRouter>,
  );
  expect(screen.getByRole("navigation", { name: "教室" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "考試" })).toHaveAttribute("aria-current", "page");
  const members = screen.getByRole("link", { name: "成員" });
  expect(members).not.toHaveAttribute("aria-current");
  fireEvent.click(members);
  expect(screen.getByRole("status")).toHaveTextContent("/members");
});

it("uses a non-submitting button for toolbar actions", () => {
  const onClick = vi.fn();
  render(<ToolbarSegment square aria-label="設定" onClick={onClick}>⚙</ToolbarSegment>);
  const button = screen.getByRole("button", { name: "設定" });
  expect(button).toHaveAttribute("type", "button");
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});

it("announces step names and progress and identifies the current step", () => {
  render(
    <MemoryRouter>
      <LifecycleStep state="done" index={1} label="出題" to="/compose" />
      <LifecycleStep state="current" index={4} label="批改" meta="38/50" to="/grade" />
      <LifecycleStep state="upcoming" index={5} label="成績" to="/results" />
    </MemoryRouter>,
  );
  expect(screen.getByRole("link", { name: "出題" })).toHaveTextContent("✓");
  const current = screen.getByRole("link", { name: "批改 38/50" });
  expect(current).toHaveAttribute("aria-current", "page");
  expect(current).toHaveTextContent("4");
  expect(screen.getByRole("link", { name: "成績" })).toHaveTextContent("5");
});

it("allows guarding same-tab navigation and keeps modified clicks native", () => {
  const guard = vi.fn((event: { preventDefault(): void }) => event.preventDefault());
  render(
    <MemoryRouter initialEntries={["/proctor"]}>
      <LifecycleStep state="done" index={1} label="出題" to="/compose" onClick={guard} />
      <Location />
    </MemoryRouter>,
  );
  const link = screen.getByRole("link", { name: "出題" });
  expect(link).toHaveAttribute("href", "/compose");
  expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
  expect(fireEvent.click(link, { metaKey: true })).toBe(true);
  expect(guard).not.toHaveBeenCalled();
  fireEvent.click(link);
  expect(guard).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveTextContent("/proctor");
});

it("links the brand home under its own name", () => {
  render(
    <MemoryRouter initialEntries={["/classrooms/1"]}>
      <ToolbarBrand to="/classrooms" label="QJudge @Edu"><img alt="" /></ToolbarBrand>
      <Location />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("link", { name: "QJudge @Edu" }));
  expect(screen.getByRole("status")).toHaveTextContent("/classrooms");
});

it("searches from a full-height field named by its label", () => {
  const onChange = vi.fn();
  render(<ToolbarSearch label="搜尋考生" value="" onChange={onChange} />);
  const field = screen.getByRole("searchbox", { name: "搜尋考生" });
  fireEvent.change(field, { target: { value: "陳" } });
  expect(onChange).toHaveBeenCalledWith("陳");
});
