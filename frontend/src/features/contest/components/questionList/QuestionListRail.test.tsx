import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuestionListRail, type QuestionListRow } from "./QuestionListRail";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: unknown, values?: Record<string, unknown>) =>
      typeof fallback === "string"
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""))
        : key,
  }),
}));

const rows: QuestionListRow[] = [
  { key: "a", label: "A", title: "救救小百" },
  { key: "g", label: "2", title: "題組", group: true },
  { key: "g1", label: "2(1)", title: "子題一", parentKey: "g" },
  { key: "g2", label: "2(2)", title: "子題二", parentKey: "g", hasIssue: true },
  { key: "c", label: "C", title: "老詹與山羊" },
];

function setup(props: Partial<Parameters<typeof QuestionListRail>[0]> = {}) {
  const handlers = { onSelect: vi.fn(), onMove: vi.fn() };
  render(
    <QuestionListRail
      label="題目"
      count={4}
      rows={rows}
      activeKey="a"
      addAction={<button type="button">新增題目</button>}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("QuestionListRail", () => {
  it("keeps the count, the views and adding on one bar", () => {
    setup();
    const bar = screen.getByRole("navigation", { name: "題目工具" });
    expect(within(bar).getByText("4 題")).toBeVisible();
    expect(within(bar).getByRole("button", { name: "清單" })).toHaveAttribute("aria-pressed", "true");
    expect(within(bar).getByRole("button", { name: "新增題目" })).toBeVisible();
  });

  it("selects a question from the list or the grid", () => {
    const { onSelect } = setup();
    fireEvent.click(screen.getByRole("button", { name: /^C.*老詹與山羊/ }));
    expect(onSelect).toHaveBeenLastCalledWith("c");
    fireEvent.click(screen.getByRole("button", { name: "格陣" }));
    fireEvent.click(screen.getByRole("button", { name: /^A/ }));
    expect(onSelect).toHaveBeenLastCalledWith("a");
  });

  it("nests a group's questions under it and moves them only among themselves", () => {
    const { onMove } = setup({ activeKey: "g1" });
    const group = screen.getByRole("group", { name: "2" });
    expect(within(group).getByRole("button", { name: /子題二/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "下移" }));
    expect(onMove).toHaveBeenCalledWith({ key: "g1", neighborKey: "g2", position: "after", parentKey: "g" });
    expect(screen.getByRole("button", { name: "上移" })).toBeDisabled();
  });

  it("moves a top question past its neighbour", () => {
    const { onMove } = setup({ activeKey: "c" });
    fireEvent.click(screen.getByRole("button", { name: "上移" }));
    expect(onMove).toHaveBeenCalledWith({ key: "c", neighborKey: "g", position: "before", parentKey: undefined });
  });

  it("offers no moving or adding when locked", () => {
    setup({ locked: true, addAction: undefined });
    expect(screen.queryByRole("button", { name: /拖曳/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "上移" })).toBeNull();
  });

  it("names the view above the list when it is the sidebar's second level", () => {
    setup({ title: "題目編輯" });
    expect(screen.getByRole("heading", { name: "題目編輯" })).toBeVisible();
  });
});
