import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ScoreBar, ScoreBarGroup } from "./prepareModel";
import { ScoreBars } from "./ScoreBars";

const bars: ScoreBar[] = [
  { id: "q1", label: "1", group: "single_choice", score: 4, share: 0.4, counted: true, issues: [] },
  { id: "q2", label: "2", group: "single_choice", score: 4, share: 0.4, counted: true, issues: ["missingAnswer"] },
  { id: "q3", label: "3", group: "essay", score: 10, share: 1, counted: true, issues: [] },
];
const groups: ScoreBarGroup[] = [
  { key: "single_choice", first: "1", last: "2", count: 2, score: 8 },
  { key: "essay", first: "3", last: "3", count: 1, score: 10 },
];

const renderBars = (onSelect = vi.fn(), extra: Partial<{ groups: ScoreBarGroup[] }> = {}) =>
  render(
    <ScoreBars bars={bars} groups={extra.groups ?? groups} label="每題配分" onSelect={onSelect}
      groupLabel={(key) => (key === "essay" ? "問答" : "單選")}
      issueLabel={(kind) => (kind === "missingAnswer" ? "沒有正解" : "仍是預設內容")} />,
  );

it("renders one focusable bar per question named by its label and score", () => {
  renderBars();
  const buttons = screen.getAllByRole("button");
  expect(buttons).toHaveLength(3);
  expect(buttons[0]).toHaveAttribute("tabindex", "0");
  expect(buttons[2]).toHaveAccessibleName(/3.*10/);
});

it("marks questions that need fixing", () => {
  renderBars();
  const flagged = screen.getByRole("button", { name: /沒有正解/ });
  expect(flagged).toHaveAttribute("data-issue", "true");
  expect(screen.getAllByRole("button").filter((bar) => bar.getAttribute("data-issue") === "true")).toHaveLength(1);
});

it("selects a bar by click and by Enter", () => {
  const onSelect = vi.fn();
  renderBars(onSelect);
  const [first, , third] = screen.getAllByRole("button");
  fireEvent.click(first);
  fireEvent.keyDown(third, { key: "Enter" });
  expect(onSelect.mock.calls).toEqual([["q1"], ["q3"]]);
});

it("labels each group with its range and subtotal", () => {
  renderBars(vi.fn(), { groups: [{ key: "single_choice", first: "1", last: "9", count: 9, score: 36 }] });
  expect(screen.getByText(/單選.*1–9.*36/)).toBeInTheDocument();
});
