import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import { ExamEditGuard } from "@/features/contest/screens/exam/ExamEditGuard";
import CodingProblemListPanel from "./CodingProblemListPanel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: unknown, values?: Record<string, unknown>) =>
      typeof fallback === "string"
        ? fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""))
        : typeof fallback === "object" && fallback !== null
          ? JSON.stringify(fallback)
          : String(_key),
  }),
}));

const problems: ContestProblemSummary[] = [
  { id: "p1", problemId: "prob1", label: "A", title: "Two Sum", order: 0, maxScore: 100 },
  { id: "p2", problemId: "prob2", label: "B", title: "Merge Intervals", order: 1, maxScore: 100 },
  { id: "p3", problemId: "prob3", label: "C", title: "Shortest Path", order: 2, maxScore: 100 },
];

describe("CodingProblemListPanel", () => {
  it("switches between list and grid views and selects a problem tile", () => {
    const onSelect = vi.fn();
    render(
      <CodingProblemListPanel
        problems={problems}
        selectedId="p1"
        onSelect={onSelect}
        onReorder={vi.fn()}
        onToggleSourcePanel={vi.fn()}
      />,
    );

    expect(screen.getByText("3 題")).toBeVisible();
    expect(screen.queryByText(/總分/)).toBeNull();
    expect(screen.queryByText("100")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "格陣" }));
    expect(screen.getByRole("button", { name: "格陣" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /B\. Merge Intervals/ }));
    expect(onSelect).toHaveBeenCalledWith("p2");
  });

  it("permits read-only list, grid, and source drawer toggles under ExamEditGuard while guarding drags", () => {
    const onAttempt = vi.fn();
    const onSelect = vi.fn();
    const onToggleSourcePanel = vi.fn();

    render(
      <ExamEditGuard active onAttempt={onAttempt}>
        <CodingProblemListPanel
          problems={problems}
          selectedId="p1"
          onSelect={onSelect}
          onReorder={vi.fn()}
          onToggleSourcePanel={onToggleSourcePanel}
        />
      </ExamEditGuard>,
    );

    const rowB = screen.getByRole("button", { name: /B\..*Merge Intervals/ });
    fireEvent.pointerDown(rowB);
    fireEvent.click(rowB);
    expect(onAttempt).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith("p2");

    const sourceBtn = screen.getByTestId("contest-editor-open-source");
    fireEvent.pointerDown(sourceBtn);
    fireEvent.click(sourceBtn);
    expect(onAttempt).not.toHaveBeenCalled();
    expect(onToggleSourcePanel).toHaveBeenCalledOnce();

    const dragHandle = screen.getByTestId("coding-sidebar-drag-p1");
    fireEvent.pointerDown(dragHandle);
    expect(onAttempt).toHaveBeenCalledOnce();

    const gridBtn = screen.getByRole("button", { name: "格陣" });
    fireEvent.pointerDown(gridBtn);
    fireEvent.click(gridBtn);
    expect(onAttempt).toHaveBeenCalledOnce();

    const nav = screen.getByRole("navigation", { name: "題目列表" });
    const tileC = within(nav).getByRole("button", { name: /C\. Shortest Path/ });
    fireEvent.pointerDown(tileC);
    fireEvent.click(tileC);
    expect(onAttempt).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledWith("p3");
  });
});
