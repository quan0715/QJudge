import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExamEditGuard } from "../../ExamEditGuard";
import type { PaperTile } from "./prepareModel";
import { PaperTiles } from "./PaperTiles";

const tiles: PaperTile[] = [
  { id: "q1", label: "1", group: "single_choice", score: 5, counted: true, issues: [] },
  { id: "q2", label: "2", group: "single_choice", score: 5, counted: true, issues: ["missingAnswer", "defaultContent"] },
  { id: "q3", label: "3", group: "essay", score: 20, counted: true, issues: [] },
];

const renderTiles = (onSelect = vi.fn()) =>
  render(
    <PaperTiles tiles={tiles} label="題號" onSelect={onSelect}
      groupLabel={(key) => (key === "essay" ? "問答" : "單選")}
      issueLabel={(kind) => (kind === "missingAnswer" ? "缺參考答案" : "預設題幹待修改")} />,
  );

it("lays out the paper as one bar, a segment per question named with its type and score", () => {
  renderTiles();
  const list = screen.getByRole("list", { name: "題號" });
  const buttons = within(list).getAllByRole("button");
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["1 單選 · 5 分", "2 缺參考答案、預設題幹待修改", "3 問答 · 20 分"]);
  expect(buttons.map((button) => button.textContent)).toEqual(["1", "2", "3"]);
});

it("sums each type under the bar once the paper mixes types", () => {
  renderTiles();
  expect(screen.getByText("單選 10 分")).toBeVisible();
  expect(screen.getByText("問答 20 分")).toBeVisible();
});

it("leaves the sums out when every question is the same type", () => {
  render(<PaperTiles tiles={tiles.slice(0, 2)} label="題號" onSelect={vi.fn()} groupLabel={() => "程式題"} issueLabel={() => "缺參考答案"} />);
  expect(screen.queryByText(/程式題 \d+ 分/)).toBeNull();
});

it("marks a question that needs fixing with what is wrong", () => {
  renderTiles();
  expect(screen.getByRole("button", { name: /^2/ })).toHaveAttribute("data-issue", "true");
  expect(screen.getByRole("button", { name: /^1/ })).not.toHaveAttribute("data-issue");
});

it("opens a question from its tile", () => {
  const onSelect = vi.fn();
  renderTiles(onSelect);
  fireEvent.click(screen.getByRole("button", { name: /^3/ }));
  expect(onSelect).toHaveBeenCalledWith("q3");
});

it("opens a question without counting as an edit of a started exam", () => {
  const onAttempt = vi.fn();
  const onSelect = vi.fn();
  render(
    <ExamEditGuard active onAttempt={onAttempt}>
      <PaperTiles tiles={tiles} label="題號" onSelect={onSelect} groupLabel={() => "單選"} issueLabel={() => "缺參考答案"} />
    </ExamEditGuard>,
  );
  const tile = screen.getByRole("button", { name: /^1/ });
  fireEvent.pointerDown(tile);
  fireEvent.click(tile);
  expect(onAttempt).not.toHaveBeenCalled();
  expect(onSelect).toHaveBeenCalledWith("q1");
});
