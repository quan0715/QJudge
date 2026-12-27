import { useEffect, useLayoutEffect, useRef } from "react";
import { useCopilot } from "@copilot";
import { readWorkspaceViews } from "../domain/findings";
import type { Workspace } from "./useWorkspace";

/**
 * Shows an exam when the agent does so while the page is open. Whatever the
 * conversation held when it was loaded is history and leaves the address alone.
 */
export function useShownExam(show: Workspace["show"], configure?: (id: string) => void): void {
  const { activeSession } = useCopilot();
  const isLoaded = activeSession.data !== null;
  // Only the current reply: a finished run can also bring in what another device did before it.
  const reply = activeSession.data?.messages.at(-1);
  /** Calls that have been dealt with; null until the conversation is there. */
  const seenRef = useRef<Set<string> | null>(null);
  const showRef = useRef({ show, configure });
  useLayoutEffect(() => {
    showRef.current = { show, configure };
  });

  useEffect(() => {
    if (!isLoaded) return;
    const views = reply ? readWorkspaceViews([reply]) : [];
    const seen = seenRef.current;
    const latest = views.filter(({ toolCallId }) => !seen?.has(toolCallId)).at(-1);
    seenRef.current = new Set([...(seen ?? []), ...views.map(({ toolCallId }) => toolCallId)]);
    if (seen && latest) {
      if (latest.workbench === "exam") showRef.current.configure?.(latest.contestId);
      else showRef.current.show(latest.contestId, latest.questionId);
    }
  }, [isLoaded, reply]);
}
