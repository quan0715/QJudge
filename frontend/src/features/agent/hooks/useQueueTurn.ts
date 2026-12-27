import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useCopilot, type CopilotRunState } from "@copilot";
import { useToast } from "@/shared/contexts";
import { useAgentSession } from "../contexts/agentSession";
import type { WaitedFor, WaitingMessage } from "../domain/messageQueue";
import { isDisconnected, isRunActive } from "../domain/runActivity";
import { useAgentRun } from "./useAgentRun";
import type { MessageHistory } from "./useMessageHistory";
import { useSettledRun } from "./useSettledRun";

interface QueueTurnOptions {
  history: MessageHistory;
  /** Something else is on its way; its outcome comes first. */
  sending: boolean;
}

/** The message that may go out, and the end of a run at which this was found out. */
interface Turn {
  waiting: WaitingMessage;
  run: CopilotRunState;
}

/**
 * The run as the waiting message should see it. "ready" only once no other run
 * follows, the last reply is complete and the run that the message waited for,
 * if there was one, was finished; "error" when that run failed, or when the
 * conversation is another one by now.
 */
export function useQueueTurn({ history, sending }: QueueTurnOptions): CopilotRunState["status"] {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { activeSession } = useCopilot();
  const { queue, reopen, returned, runCheck } = useAgentSession();
  const run = useAgentRun();
  const settled = useSettledRun();
  const waiting = useSyncExternalStore(queue.subscribe, queue.getSnapshot);
  const isChecking = useSyncExternalStore(runCheck.subscribe, runCheck.getSnapshot);
  const [turn, setTurn] = useState<Turn | null>(null);
  const { readLastRun } = history;

  const sessionId = activeSession.status === "ready" ? activeSession.id : null;
  const isActive = isRunActive(run);
  const isLost = isDisconnected(run);
  const waitsForRef = useRef<WaitedFor>("nothing");
  useLayoutEffect(() => {
    if (!isActive) waitsForRef.current = "nothing";
    else if (!isLost) waitsForRef.current = "run";
    // A lost connection hides the run that was seen before, or none.
    else if (waitsForRef.current === "nothing") waitsForRef.current = "connection";
    if (waiting !== null && sessionId !== null) queue.follow(sessionId, waitsForRef.current);
  }, [isActive, isLost, queue, sessionId, waiting]);

  const isOver = run.status === "ready" || (run.status === "error" && !isActive);
  const isSettled = sessionId !== null && isOver && !isChecking && !sending;
  useEffect(() => {
    if (!isSettled || waiting === null || waiting.isSending || !queue.isOf(sessionId)) return;
    let isCurrent = true;
    const judge = async () => {
      // A run that the check has found is on screen only after the next render.
      await settled();
      if (!isCurrent) return;
      const waitedFor = queue.waitedFor();
      const last = waitedFor === "nothing" ? "completed" : await readLastRun();
      if (!isCurrent) return;
      if (last === "goesOn") return reopen();
      if (last === "completed" || (last === "unfinished" && waitedFor !== "run")) {
        setTurn({ waiting, run });
        return;
      }
      // Here and now: this page may be about to be replaced, and the next one would send it.
      const text = queue.cancel();
      if (text === null) return;
      returned.add(text);
      showToast({ kind: "error", title: t("problem.notSent") });
    };
    void judge();
    return () => {
      isCurrent = false;
    };
  }, [isSettled, queue, readLastRun, reopen, returned, run, sessionId, settled, showToast, t, waiting]);

  if (sending || sessionId === null) return "streaming";
  if (!queue.isOf(sessionId)) return "error";
  if (run.status === "error" && !isActive && queue.waitedFor() === "run") return "error";
  return isSettled && turn?.waiting === waiting && turn.run === run ? "ready" : "streaming";
}
