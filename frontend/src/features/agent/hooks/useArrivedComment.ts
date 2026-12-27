import { useEffect } from "react";
import { useCopilot } from "@copilot";
import { useAgentDraft, useAgentSession } from "../contexts/agentSession";
import { messagePositions } from "../domain/messageHistory";
import { approvalHistory } from "../domain/messageSegments";

/**
 * Takes a comment out of the input once the conversation shows that it arrived
 * after all. Left there, it would go out a second time.
 */
export function useArrivedComment(): void {
  const { activeSession } = useCopilot();
  const { unconfirmedRef } = useAgentSession();
  const [, setDraft] = useAgentDraft();
  const messages = activeSession.data?.messages;

  useEffect(() => {
    const own = unconfirmedRef.current;
    const comment = own?.entry.decisions.find(({ message }) => message)?.message;
    if (!own || !comment || !messages) return;
    const reply = messages[messagePositions(messages).indexOf(own.position)];
    const round = reply && approvalHistory(reply).at(own.index);
    if (!round?.decisions.some(({ message }) => message === comment)) return;
    unconfirmedRef.current = null;
    setDraft((current) => {
      if (current.trim() === comment) return "";
      // putBack may already have restored it ahead of a newer draft.
      const restored = comment + "\n\n";
      return current.startsWith(restored) ? current.slice(restored.length) : current;
    });
  }, [messages, setDraft, unconfirmedRef]);
}
