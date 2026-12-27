import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useCopilot,
  useCopilotRun,
  type CopilotApprovalDecision,
  type CopilotApprovalRequest,
  type CopilotMessage,
} from "@copilot";
import { useToast } from "@/shared/contexts";
import { useAgentSession } from "../contexts/agentSession";
import type { SentDecision } from "../domain/decisionResults";
import { messagePositions } from "../domain/messageHistory";
import { approvalHistory } from "../domain/messageSegments";
import { messageText } from "../domain/messageText";
import { submissionResult } from "../domain/submission";
import { isFocusLeft } from "./usePanes";
import { useSettledRun } from "./useSettledRun";

/** A request that waits for the teacher, and the pause it belongs to. */
export interface Pause {
  runId: string;
  pauseSequence: number;
  request: CopilotApprovalRequest;
}

/** What the decisions alone do not tell. */
type DecisionDetails = Pick<SentDecision, "counts"> & Partial<Pick<SentDecision, "leftOut">>;

const NO_MESSAGES: readonly CopilotMessage[] = [];

/** These decisions as the conversation will show them once the server returns them. */
function sentDecision(
  messages: readonly CopilotMessage[],
  sent: readonly SentDecision[],
  decisions: readonly CopilotApprovalDecision[],
  details: DecisionDetails,
): SentDecision | null {
  const reply = messages.at(-1);
  if (reply?.role !== "assistant") return null;
  const position = messagePositions(messages).at(-1) ?? 0;
  const rounds = sent.filter((item) => item.position === position).map(({ index }) => index + 1);
  return {
    position,
    index: Math.max(approvalHistory(reply).length, ...rounds),
    entry: {
      contentOffset: [...messageText(reply)].length,
      decisions: decisions.map((decision) => ({
        type: decision.type,
        ...(decision.type === "reject" && decision.message && { message: decision.message }),
      })),
    },
    leftOut: [],
    ...details,
  };
}

/**
 * Sends the decisions for one pause, at most once at a time, and tells the
 * teacher when they did not get through. It never sends anything again itself.
 */
export function useDecisionSubmit() {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { pauses, reopen, reviewMemory: reviewMemoryRef, unconfirmedRef } = useAgentSession();
  const { activeSession } = useCopilot();
  const { state, submitApproval } = useCopilotRun();
  const settled = useSettledRun();
  const [sent, setSent] = useState<readonly SentDecision[]>([]);

  // `submit` goes on after renders that its caller has not seen.
  const latest = { state, sent, messages: activeSession.data?.messages ?? NO_MESSAGES };
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  });

  /** Resolves to whether the server took them. */
  const submit = useCallback(
    async (
      { runId, pauseSequence }: Pause,
      decisions: CopilotApprovalDecision[],
      details: DecisionDetails,
    ): Promise<boolean> => {
      const { state, sent, messages } = latestRef.current;
      // The runtime does nothing for a run that is not waiting, which would look like success.
      if (state.status !== "awaiting-approval" || state.run.id !== runId) return false;
      if (!pauses.begin(runId, pauseSequence)) return false;
      const own = sentDecision(messages, sent, decisions, details);
      if (own) setSent((current) => [...current, own]);
      unconfirmedRef.current = null;

      await submitApproval({ decisions, pauseSequence });
      const outcome = await settled();
      const result = submissionResult(outcome);
      // A task switch may restore an unfinished review. Once the request may
      // have reached the server, only its fresh response can restore this pause.
      if (result !== "refused" && reviewMemoryRef?.current?.key === `${runId}:${pauseSequence}`) {
        reviewMemoryRef.current = null;
      }
      if (result === "sent") {
        pauses.close(runId, pauseSequence);
        return true;
      }
      setSent((current) => current.filter((item) => item !== own));
      if (result !== "refused") unconfirmedRef.current = own;
      if (result === "decided") pauses.close(runId, pauseSequence);
      else pauses.release(runId, pauseSequence);
      if (outcome === null) return false;
      // Once decided elsewhere, nothing is left to do at the question.
      if (result !== "refused") reopen({ focusInput: result === "decided" && isFocusLeft() });
      showToast(
        result === "decided"
          ? { kind: "info", title: t("review.decidedElsewhere") }
          : { kind: "error", title: t(result === "refused" ? "review.notSent" : "review.unknownResult") },
      );
      return false;
    },
    [pauses, reopen, reviewMemoryRef, settled, showToast, submitApproval, t, unconfirmedRef],
  );

  return { submit, sent };
}
