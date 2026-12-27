import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCopilot, useCopilotRun } from "@copilot";
import { useToast } from "@/shared/contexts";
import { useAgentSession } from "../contexts/agentSession";
import { isRunActive } from "../domain/runActivity";
import { useAgentRun } from "./useAgentRun";
import { useSettledRun } from "./useSettledRun";

interface AgentSendOptions {
  /**
   * Runs before anything goes out; resolves to what goes with a message. When it
   * rejects, nothing is sent and its message tells the teacher why.
   */
  prepare(): Promise<Record<string, unknown>>;
  /** Takes a comment on changes that wait for the teacher, and tells what went wrong itself. */
  reply(text: string): Promise<{ undeliveredMessage: string | null }>;
}

/** A message is held back unseen for this long while the server is asked for the current run. */
const CHECK_LIMIT_MS = 1_000;

/**
 * Sends text to the agent: an answer when it asked something, a comment when
 * its changes wait for the teacher, else a message. One at a time, wherever it
 * comes from; `send` resolves to false when the text did not go out. A message
 * that cannot go out yet is given to `whenBusy`, which tells whether it keeps it.
 */
export function useAgentSend({ prepare, reply }: AgentSendOptions): {
  send(text: string, whenBusy?: (text: string) => boolean): Promise<boolean>;
  sending: boolean;
} {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { send: sendMessage } = useCopilot();
  const { submitAnswer } = useCopilotRun();
  const run = useAgentRun();
  const { status } = run;
  const isActive = isRunActive(run);
  const { hold, runCheck } = useAgentSession();
  const settled = useSettledRun();
  const [sending, setSending] = useState(false);
  const inFlightRef = useRef(false);

  const isActiveRef = useRef(isActive);
  useLayoutEffect(() => {
    isActiveRef.current = isActive;
  });
  const isGoneRef = useRef(false);
  useLayoutEffect(() => {
    isGoneRef.current = false;
    return () => {
      isGoneRef.current = true;
    };
  }, []);

  const send = useCallback(
    async (text: string, whenBusy: (text: string) => boolean = () => false) => {
      if (inFlightRef.current) return false;
      const answering = status === "awaiting-answer";
      const isMessage = !answering && status !== "awaiting-approval";
      if (isMessage && isActive) return whenBusy(text);
      inFlightRef.current = true;
      setSending(true);
      const release = hold();
      try {
        if (isMessage && runCheck.getSnapshot()) {
          await Promise.race([
            runCheck.finished(),
            new Promise((resolve) => setTimeout(resolve, CHECK_LIMIT_MS)),
          ]);
          // This page is gone. When another took its place, the text is still in the
          // input there or comes back to it. Leaving `/agent` drops it with the draft.
          if ((await settled()) === null) return false;
          if (runCheck.getSnapshot() || isActiveRef.current) return whenBusy(text);
        }
        const metadata = await prepare().catch((reason: Error) => {
          // The same: nobody is here to be told.
          if (isGoneRef.current) return null;
          showToast({
            kind: "error",
            title: t(answering ? "problem.notAnswered" : "problem.notSent"),
            subtitle: reason.message,
          });
          return null;
        });
        let accepted = metadata !== null;
        if (metadata !== null) {
          if (status === "awaiting-approval") return (await reply(text)).undeliveredMessage === null;
          if (answering) await submitAnswer(text);
          else accepted = (await sendMessage({ text, metadata })).accepted;
        }
        // Lets the next one through only once the outcome is on screen: until
        // then the run state seen by a click is the old one.
        const outcome = await settled();
        if (!accepted || !answering) return accepted;
        // submitAnswer resolves either way; only the run state tells how it went.
        // Without one the answer may be lost, so its text stays in the input.
        return outcome !== null && !(outcome.status === "awaiting-answer" && outcome.interactionError);
      } finally {
        inFlightRef.current = false;
        setSending(false);
        release();
      }
    },
    [hold, isActive, prepare, reply, runCheck, sendMessage, settled, showToast, status, submitAnswer, t],
  );

  return { send, sending };
}
