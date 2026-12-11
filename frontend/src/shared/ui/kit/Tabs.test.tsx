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
