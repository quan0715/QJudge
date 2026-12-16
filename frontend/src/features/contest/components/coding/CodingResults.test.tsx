import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { ExecutionState } from "@/core/types/solver.types";
import { CodingResults } from "./CodingResults";

const practice = [{ id: "sample", input: "1" }, { id: "custom", input: "2", source: "custom" as const }];
const panel = (state: ExecutionState) => <CodingResults state={state} testCases={practice} />;

it("uses only the graded total, never practice cases, while a submission is queued", () => {
  const view = render(panel({ type: "submit", status: "running", result: null }));
  expect(screen.getByRole("heading", { name: "判題中" })).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(panel({ type: "submit", status: "polling", queued: true,
    result: { type: "submit", status: "Pending", total: 104, passed: 0 } }));
  expect(screen.getByText("排隊中")).toBeVisible();
  const chips = within(screen.getByRole("group", { name: "測資" })).getAllByRole("button");
  expect(chips).toHaveLength(104);
  expect(chips.every(button => button.matches(":disabled"))).toBe(true);
  expect(chips[103]).toHaveTextContent("#104");
  view.rerender(panel({ type: "submit", status: "error", error: "連線失敗", result: null }));
  expect(screen.getByText("連線失敗")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

it("lists practice inputs immediately and updates only cases reported by the judge", () => {
  const view = render(panel({ type: "test", status: "running", result: null }));
  expect(screen.getByRole("heading", { name: "測試中" })).toBeVisible();
  expect(screen.getAllByRole("button")).toHaveLength(2);
  view.rerender(panel({ type: "test", status: "polling", result: {
    type: "run", passed: 1, failed: 0, total: 2,
    cases: [{ id: "sample", passed: true, status: "AC" }],
  } }));
  expect(screen.getByRole("button", { name: /#1 AC/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: /#2 執行中/ })).toBeDisabled();
  expect(screen.queryByText("輸入")).toBeNull();
});
