import { useEffect, useLayoutEffect, useRef } from "react";
import { useCopilot } from "@copilot";
import { finishedExamWrites } from "../domain/decisionResults";
import { isRunActive } from "../domain/runActivity";
import { useAgentRun } from "./useAgentRun";
import type { Workspace } from "./useWorkspace";

/**
 * Reads the open exam again after the agent wrote to an exam, and when its run
 * ends. Not while `isReviewing`: the review does so itself before it goes away.
 */
export function useExamRefresh({ examId, refresh }: Workspace, isReviewing: boolean): void {
  const { activeSession } = useCopilot();
  const isActive = isRunActive(useAgentRun());
  const isLoaded = activeSession.data !== null;
  const reply = activeSession.data?.messages.at(-1);
  const writes = reply?.role === "assistant" ? finishedExamWrites(reply).length : 0;

  const latest = { examId, refresh, isReviewing };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  /** Null until the conversation is there: what it held by then is history. */
  const previousRef = useRef<{ isActive: boolean; writes: number } | null>(null);
  useEffect(() => {
    if (!isLoaded) return;
    const previous = previousRef.current;
    previousRef.current = { isActive, writes };
    if (!previous || !((previous.isActive && !isActive) || writes > previous.writes)) return;
    const { examId, refresh, isReviewing } = latestRef.current;
    if (examId !== null && !isReviewing) void refresh().catch(() => undefined);
  }, [isActive, isLoaded, writes]);
}
