import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useCopilot, type CopilotMessage } from "@copilot";
import { useAgentSession } from "../contexts/agentSession";
import { isRunActive } from "../domain/runActivity";
import { useAgentRun } from "./useAgentRun";
import { useSettledRun } from "./useSettledRun";

const NO_MESSAGES: readonly CopilotMessage[] = [];

/**
 * Calls `onMissed` when a run has ended unseen: while the connection was lost,
 * or while the page loaded, between its messages and the look for their run.
 * The runtime then finds no run, but does not load what it had still written.
 * Stop the run through the returned function, which is not such an end.
 */
export function useMissedEnding(onMissed: () => void): { stop(): Promise<void> } {
  const { activeSession, stop: stopRun } = useCopilot();
  const { runCheck } = useAgentSession();
  const run = useAgentRun();
  const settled = useSettledRun();
  const isChecking = useSyncExternalStore(runCheck.subscribe, runCheck.getSnapshot);
  const messages = activeSession.data?.messages ?? NO_MESSAGES;
  // A new object with every load that finds the last reply unfinished.
  const openReply = activeSession.data?.metadata?.isReplyOpen === true ? activeSession.data.metadata : null;
  const isActive = isRunActive(run);
  const isStoppingRef = useRef(false);
  const previousRef = useRef({ isActive, messages });
  /** One look per load: the server may go on calling a reply unfinished that no run writes any more. */
  const lookedForRef = useRef<typeof openReply>(null);

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { isActive, messages };
    if (run.status !== "ready" || isStoppingRef.current) return;
    const look = () => {
      lookedForRef.current = openReply;
      onMissed();
    };
    // An end that was seen brings the messages from the server, all new objects.
    if (previous.isActive && messages.some((message) => previous.messages.includes(message))) return look();
    if (isChecking || openReply === null || lookedForRef.current === openReply) return;
    let isCurrent = true;
    // A run that the check has found is on screen only after the next render.
    void settled().then((state) => {
      if (isCurrent && state?.status === "ready") look();
    });
    return () => {
      isCurrent = false;
    };
  }, [isActive, isChecking, messages, onMissed, openReply, run.status, settled]);

  const stop = useCallback(async () => {
    isStoppingRef.current = true;
    try {
      await stopRun();
    } finally {
      isStoppingRef.current = false;
    }
  }, [stopRun]);

  return { stop };
}
