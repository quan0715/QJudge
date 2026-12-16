import { useContext, useState } from "react";
import type { ExecutionState } from "@/core/types/solver.types";
import { JudgeQueueContext } from "@/features/problems/contexts/judgeQueueStore";
import { useContestRuntimeNavigator } from "../../contexts/useContestRuntimeNavigator";
import { codingAnswerState } from "../../domain/studentAnswerState";

export function useAcceptedProblem(state: ExecutionState, visible: boolean, pending: boolean) {
  const nav = useContestRuntimeNavigator();
  const queue = useContext(JudgeQueueContext);
  const current = nav?.items[nav.activeIndex];
  const problem = current?.kind === "coding" ? current.data : null;
  // A new run can mask an earlier AC behind the rail's "judging" status.
  const passed = pending && problem && nav && (codingAnswerState(problem, nav).accepted ||
    queue?.runs.some(run => run.problemId === problem.problemId && run.status === "complete" &&
      run.result?.type === "submit" && run.result.status === "AC"));

  // The panel is keyed by run. Only arm it while watching a live submission,
  // before its own verdict updates the navigation and the submission history.
  const eligible = visible && pending && state.type === "submit" && !!problem && !passed;
  const [first, setFirst] = useState(eligible);
  if ((pending || !visible) && first !== eligible) setFirst(eligible);

  if (!nav || !problem || state.status !== "complete" || state.type !== "submit" ||
    state.result?.type !== "submit" || state.result.status !== "AC") return null;

  let allPassed = true;
  for (let offset = 1; offset < nav.items.length; offset++) {
    const index = (nav.activeIndex + offset) % nav.items.length;
    const item = nav.items[index];
    if (item.kind !== "coding") continue;
    const answer = codingAnswerState(item.data, nav);
    if (answer.accepted) continue;
    allPassed = false;
    if (!answer.judging) {
      return { first, next: { label: item.data.label, select: () => nav.onSelect(index) }, allPassed };
    }
  }
  return { first, next: null, allPassed };
}
