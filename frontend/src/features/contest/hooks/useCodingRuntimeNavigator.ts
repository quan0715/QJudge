import { useMemo, useState, useCallback } from "react";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import type { JudgeProblemStatus } from "@/features/problems/contexts/judgeQueueStore";
import { useRegisterContestRuntimeNavigator } from "../contexts/useContestRuntimeNavigator";

export function useCodingRuntimeNavigator(
  problems: ContestProblemSummary[],
  selectedId: string | null | undefined,
  answeredIds: Set<string>,
  selectProblem: (id: string) => void,
  judgeStatuses: Record<string, JudgeProblemStatus>,
  judgeVerdicts?: Record<string, string>,
) {
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const selectTab = useCallback((index: number) => {
    setActiveTabIndex(index);
    setCollapsed(false);
  }, []);
  const state = useMemo(() => problems.length ? {
    coding: true,
    statementCollapsed: collapsed,
    activeTabIndex,
    selectTab,
    items: problems.map((data) => ({ kind: "coding" as const, data })),
    activeIndex: Math.max(0, problems.findIndex((p) => p.id === selectedId)),
    answeredIds,
    judgeStatuses,
    judgeVerdicts,
    onSelect: (index: number) => { if (problems[index]) { selectProblem(problems[index].id); selectTab(0); } },
  } : null, [problems, selectedId, answeredIds, judgeStatuses, judgeVerdicts, selectProblem, activeTabIndex, selectTab, collapsed]);
  useRegisterContestRuntimeNavigator(state, problems.length > 0);
  return { activeTabIndex, selectTab, collapsed, setCollapsed };
}
