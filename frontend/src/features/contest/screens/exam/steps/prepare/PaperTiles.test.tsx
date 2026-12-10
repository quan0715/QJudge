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

it("lays out one tile per question in paper order with its type and score", () => {
  renderTiles();
  const list = screen.getByRole("list", { name: "題號" });
  const buttons = within(list).getAllByRole("button");
  expect(buttons.map((button) => button.textContent)).toEqual(["1單選 · 5 分", "2缺參考答案、預設題幹待修改", "3問答 · 20 分"]);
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
