import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ExecutionState } from "@/core/types/solver.types";
import { ContestRuntimeNavigatorContext, type ContestRuntimeNavigatorState } from "../../contexts/contestRuntimeNavigatorStore";
import { useAcceptedProblem } from "./useAcceptedProblem";

const ac: ExecutionState = {
  type: "submit", status: "complete",
  result: { type: "submit", status: "AC", total: 1, passed: 1 },
};
const running: ExecutionState = { type: "submit", status: "running", result: null };

function setup(answered: string[], state = running) {
  const navigator: ContestRuntimeNavigatorState = {
    items: ["A", "B", "C", "D"].map(label => ({
      kind: "coding", data: { label, title: label, id: label, problemId: "p" + label },
    })),
    activeIndex: 0, answeredIds: new Set(answered), onSelect: vi.fn(),
  };
  const hook = renderHook(({ run, visible }) => useAcceptedProblem(run, visible, run.status === "running"), {
    initialProps: { run: state, visible: true },
    wrapper: ({ children }) => (
      <ContestRuntimeNavigatorContext.Provider value={{ navigator, setNavigator: vi.fn() }}>
        {children}
      </ContestRuntimeNavigatorContext.Provider>
    ),
  });
  return { ...hook, navigator };
}

it("keeps the first pass when the rail updates and skips judging and solved problems", () => {
  const { navigator, rerender, result } = setup(["C"]);
  navigator.judgeStatuses = { pA: "accepted", pB: "judging" };
  rerender({ run: ac, visible: true });
  expect(result.current).toMatchObject({ first: true, next: { label: "D" } });
  expect(navigator.onSelect).not.toHaveBeenCalled();
  result.current?.next?.select();
  expect(navigator.onSelect).toHaveBeenCalledWith(3);
});

it("waits for outstanding verdicts before reporting all problems passed", () => {
  const { navigator, rerender, result } = setup(["B", "C"]);
  navigator.judgeStatuses = { pD: "judging" };
  rerender({ run: ac, visible: true });
  expect(result.current).toMatchObject({ next: null, allPassed: false });
  navigator.judgeStatuses = { pD: "accepted" };
  rerender({ run: ac, visible: true });
  expect(result.current).toMatchObject({ next: null, allPassed: true });
});

it("never replays a restored, previously passed or off-screen verdict", () => {
  expect(setup([], ac).result.current?.first).toBe(false);
  const prior = setup(["A"]);
  prior.rerender({ run: ac, visible: true });
  expect(prior.result.current?.first).toBe(false);
  const hidden = setup([]);
  hidden.rerender({ run: ac, visible: false });
  hidden.rerender({ run: ac, visible: true });
  expect(hidden.result.current?.first).toBe(false);
});
