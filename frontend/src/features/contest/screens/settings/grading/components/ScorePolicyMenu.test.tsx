import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ScorePolicyMenu from "./ScorePolicyMenu";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, fallback?: unknown) => (typeof fallback === "string" ? fallback : key) }),
}));

vi.mock("./ScorePolicyImpactDialog", () => ({ default: () => null }));
vi.mock("./RedistributeTargetModal", () => ({ default: () => null }));

describe("ScorePolicyMenu", () => {
  it("shows the caller's items in the same menu as the policies", () => {
    render(
      <MemoryRouter>
        <ScorePolicyMenu
          questionId="q1"
          questionIndex={1}
          currentPolicy="normal"
          impactContext={{ questions: [], studentIds: [], answersByStudent: new Map() }}
          menuLabel="更多操作"
          leadingItems={[{ key: "rubric", label: "AI 評分標準", onSelect: vi.fn() }]}
          trailingItems={[{ key: "revert", label: "撤回此題 AI 分數", danger: true, onSelect: vi.fn() }]}
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("button", { name: "更多操作" })).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "更多操作" }), { key: "ArrowDown" });
    expect(screen.getByText("AI 評分標準")).toBeInTheDocument();
    expect(screen.getByText("設為不計分")).toBeInTheDocument();
    expect(screen.getByText("撤回此題 AI 分數")).toBeInTheDocument();
  });
});
