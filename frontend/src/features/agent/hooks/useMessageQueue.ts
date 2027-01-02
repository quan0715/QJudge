import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { CopilotRunState } from "@copilot";
import { useAgentSession } from "../contexts/agentSession";

interface MessageQueueInput {
  workspace?: string;
  /** "ready" sends the message, "error" gives it back; it waits through everything else. */
  runStatus: CopilotRunState["status"];
  send(text: string): Promise<boolean>;
  restoreDraft(text: string): void;
}

export interface MessageQueueState {
  queued: string | null;
  /** The message is on its way: it can no longer be taken back. */
  isSending: boolean;
  /** False when another message is waiting. */
  enqueue(text: string): boolean;
  cancel(): void;
}

/** The message that waits until the assistant is done. */
export function useMessageQueue({ workspace, runStatus, send, restoreDraft }: MessageQueueInput): MessageQueueState {
  const { queue } = useAgentSession();
  const waiting = useSyncExternalStore(queue.subscribe, queue.getSnapshot);

  const enqueue = useCallback((text: string) => queue.add(text, workspace), [queue, workspace]);

  const cancel = useCallback(() => {
    const text = queue.cancel();
    if (text !== null) restoreDraft(text);
  }, [queue, restoreDraft]);

  useEffect(() => {
    if (waiting === null || waiting.isSending) return;
    if (runStatus === "error" || waiting.workspace !== workspace) return cancel();
    if (runStatus !== "ready") return;
    const deliver = async () => {
      const text = queue.begin();
      if (text === null) return;
      let accepted = false;
      try {
        accepted = await send(text);
      } finally {
        queue.finish();
        if (!accepted) restoreDraft(text);
      }
    };
    void deliver();
  }, [cancel, queue, restoreDraft, runStatus, send, waiting, workspace]);

  return {
    queued: waiting?.text ?? null,
    isSending: waiting?.isSending ?? false,
    enqueue,
    cancel,
  };
}
