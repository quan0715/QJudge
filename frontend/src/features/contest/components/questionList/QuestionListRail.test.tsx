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
  { key: "a", label: "A", title: "救救小百", score: 4 },
  { key: "g", label: "2", title: "題組", group: true, score: 6 },
  { key: "g1", label: "2(1)", title: "子題一", parentKey: "g", score: 3 },
  { key: "g2", label: "2(2)", title: "子題二", parentKey: "g", hasIssue: true, score: 3 },
  { key: "c", label: "C", title: "老詹與山羊", score: 10 },
];

function setup(props: Partial<Parameters<typeof QuestionListRail>[0]> = {}) {
  const handlers = { onSelect: vi.fn(), onMove: vi.fn() };
  render(
    <QuestionListRail
      label="題目"
      total={20}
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
  it("keeps the full score and adding on one bar, with the list as the only view", () => {
    setup();
    const bar = screen.getByRole("navigation", { name: "題目工具" });
    expect(within(bar).getByText("滿分 20")).toBeVisible();
    expect(within(bar).queryByText(/題$/)).toBeNull();
    expect(within(bar).getByRole("button", { name: "新增題目" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "格陣" })).toBeNull();
    expect(screen.queryByRole("button", { name: "清單" })).toBeNull();
  });

  it("shows each question's score on its row", () => {
    setup();
    const row = (key: string) => document.querySelector<HTMLElement>(`[data-row-key="${key}"]`)!;
    expect(within(row("a")).getByText("4")).toBeVisible();
    expect(within(row("c")).getByText("10")).toBeVisible();
    expect(within(row("g1")).getByText("3")).toBeVisible();
  });

  it("reorders by dragging only, with no move buttons", () => {
    setup();
    expect(screen.queryByRole("button", { name: "上移" })).toBeNull();
    expect(screen.queryByRole("button", { name: "下移" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /拖曳排序/ }).length).toBeGreaterThan(0);
  });

  it("selects a question from the list", () => {
    const { onSelect } = setup();
    fireEvent.click(screen.getByRole("button", { name: /^C.*老詹與山羊/ }));
    expect(onSelect).toHaveBeenLastCalledWith("c");
  });

  it("nests a group's questions under it and moves them only among themselves", () => {
    const { onMove } = setup({ activeKey: "g1" });
    const group = screen.getByRole("group", { name: "2" });
    expect(within(group).getByRole("button", { name: /子題二/ })).toBeVisible();
    const handle = screen.getByRole("button", { name: "拖曳排序 2(1)" });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onMove).toHaveBeenCalledWith({ key: "g1", neighborKey: "g2", position: "after", parentKey: "g" });
  });

  it("moves a top question past its neighbour", () => {
    const { onMove } = setup();
    fireEvent.keyDown(screen.getByRole("button", { name: "拖曳排序 C" }), { key: "ArrowUp" });
    expect(onMove).toHaveBeenCalledWith({ key: "c", neighborKey: "g", position: "before", parentKey: undefined });
  });

  it("offers no moving or adding when locked", () => {
    setup({ locked: true, addAction: undefined });
    expect(screen.queryByRole("button", { name: /拖曳/ })).toBeNull();
  });

  it("names the view above the list when it is the sidebar's second level", () => {
    setup({ title: "題目編輯" });
    expect(screen.getByRole("heading", { name: "題目編輯" })).toBeVisible();
  });
});
