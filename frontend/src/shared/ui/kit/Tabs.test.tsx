import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Settings } from "@carbon/icons-react";
import { Tabs } from "./Tabs";

function Harness() {
  const [current, setCurrent] = useState("a");
  return (
    <Tabs label="分頁" current={current} onSelect={setCurrent}
      tabs={[{ key: "a", label: "甲", icon: Settings }, { key: "b", label: "乙" }, { key: "c", label: "丙" }]}>
      <p>內容 {current}</p>
    </Tabs>
  );
}

it("names its tabs, marks the current one and labels the panel with it", () => {
  render(<Harness />);
  expect(screen.getByRole("tablist", { name: "分頁" })).toHaveTextContent("甲/乙/丙");
  expect(screen.getByRole("tab", { name: "甲" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "甲" })).toHaveTextContent("內容 a");
});

it("moves to a tab by click and by arrow keys, wrapping around", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("tab", { name: "乙" }));
  expect(screen.getByRole("tabpanel", { name: "乙" })).toHaveTextContent("內容 b");
  fireEvent.keyDown(screen.getByRole("tab", { name: "乙" }), { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "丙" })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("tab", { name: "丙" }), { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "甲" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "甲" })).toHaveAttribute("tabindex", "0");
  expect(screen.getByRole("tab", { name: "乙" })).toHaveAttribute("tabindex", "-1");
});

it("keeps inactive fields mounted and connects each tab to its own panel", () => {
  function Form() {
    const [current, setCurrent] = useState("a");
    return (
      <Tabs label="編輯" current={current} onSelect={setCurrent}
        tabs={[{ key: "a", label: "基本資訊" }, { key: "b", label: "內容" }]}
        panels={{ a: <input aria-label="標題" />, b: <textarea aria-label="敘述" /> }} />
    );
  }
  render(<Form />);
  const [first, last] = screen.getAllByRole("tab");
  const title = screen.getByLabelText("標題");
  fireEvent.change(title, { target: { value: "編輯中" } });
  fireEvent.keyDown(first, { key: "End" });
  expect(last).toHaveFocus();
  expect(last).toHaveAttribute("aria-controls", screen.getByRole("tabpanel", { name: "內容" }).id);
  expect(title).not.toBeVisible();
  fireEvent.keyDown(last, { key: "Home" });
  expect(first).toHaveFocus();
  expect(first).toHaveAttribute("aria-controls", screen.getByRole("tabpanel", { name: "基本資訊" }).id);
  expect(screen.getByRole("textbox")).toHaveValue("編輯中");
});

it.each(["slash", "underline"] as const)("shares tab semantics and keyboard navigation in %s", (variant) => {
  function View() {
    const [current, setCurrent] = useState("first");
    return (
      <Tabs label="檢視" variant={variant} current={current} onSelect={setCurrent}
        tabs={[{ key: "first", label: "第一頁", icon: Settings }, { key: "last", label: "最後一頁", icon: Settings }]}>
        {current}
      </Tabs>
    );
  }
  render(<View />);
  const first = screen.getByRole("tab", { name: "第一頁" });
  const last = screen.getByRole("tab", { name: "最後一頁" });
  fireEvent.keyDown(first, { key: "ArrowLeft" });
  expect(last).toHaveFocus();
  expect(last).toHaveAttribute("aria-controls", screen.getByRole("tabpanel", { name: "最後一頁" }).id);
  expect(first).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("tablist").textContent?.includes("/")).toBe(variant === "slash");
});

it("can change the selected emphasis without changing the tab or its layout", () => {
  const props = { label: "準備", current: "paper", onSelect: () => {},
    tabs: [{ key: "paper", label: "題目設定" }, { key: "publish", label: "發布確認" }] };
  const { rerender } = render(<Tabs {...props}>試卷</Tabs>);
  const list = screen.getByRole("tablist");
  expect(list).toHaveAttribute("data-emphasis", "primary");
  rerender(<Tabs {...props} emphasis="neutral">試卷</Tabs>);
  expect(list).toHaveAttribute("data-emphasis", "neutral");
  expect(list).toHaveAttribute("data-variant", "slash");
  expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("題目設定");
});
