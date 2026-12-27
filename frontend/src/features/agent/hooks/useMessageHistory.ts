import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCopilot, type CopilotMessage } from "@copilot";
import { useToast } from "@/shared/contexts";
import { useAgentSession } from "../contexts/agentSession";
import {
  mergeMessageHistory,
  messageOrdinal,
  messagePositions,
  messageSessionId,
  withWholeMessages,
} from "../domain/messageHistory";

const EMPTY: CopilotMessage[] = [];

export type MessageHistory = ReturnType<typeof useMessageHistory>;

/** The whole conversation as far as it has been read, not just the server's latest messages. */
export function useMessageHistory() {
  const { t } = useTranslation("agent");
  const { showToast } = useToast();
  const { activeSession } = useCopilot();
  const { getMessagesBefore, getLatest, reopen: replacePage } = useAgentSession();
  const isGoneRef = useRef(false);
  useLayoutEffect(() => {
    isGoneRef.current = false;
    return () => {
      isGoneRef.current = true;
    };
  }, []);
  /** An answer that comes late must not replace the page that took this one's place. */
  const reopen = useCallback(() => {
    if (!isGoneRef.current) replacePage();
  }, [replacePage]);
  const latest = activeSession.data?.messages ?? EMPTY;
  // `whole` holds replies that the runtime only knows in part, see `catchUp`.
  const [history, setHistory] = useState({ latest, messages: latest, whole: EMPTY });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingRef = useRef(false);

  if (history.latest !== latest) {
    const { messages, whole } = history;
    setHistory({ latest, messages: mergeMessageHistory(messages, withWholeMessages(latest, whole)), whole });
  }

  const { messages } = history;
  const oldest = messages.find(({ id }) => messageOrdinal(id) !== null);
  const oldestId = oldest?.id ?? null;

  const loadOlder = useCallback(async () => {
    const before = oldestId === null ? null : messageOrdinal(oldestId);
    if (oldestId === null || before === null || before <= 1 || loadingRef.current) return;
    loadingRef.current = true;
    setLoadingOlder(true);
    try {
      const older = await getMessagesBefore(before);
      // Nothing before a message that is not the first, or messages of another
      // conversation: another device has restarted it.
      if (older.length === 0 || messageSessionId(older[0].id) !== messageSessionId(oldestId)) {
        reopen();
        return;
      }
      setHistory((current) => ({ ...current, messages: mergeMessageHistory(older, current.messages) }));
    } catch {
      showToast({ kind: "error", title: t("olderFailed") });
    } finally {
      loadingRef.current = false;
      setLoadingOlder(false);
    }
  }, [getMessagesBefore, oldestId, reopen, showToast, t]);

  const latestRef = useRef({ sessionId: activeSession.id, messages });
  useLayoutEffect(() => {
    latestRef.current = { sessionId: activeSession.id, messages };
  });

  const readingRef = useRef<ReturnType<typeof getLatest> | null>(null);
  /** Completes the last reply in place, unless the conversation has moved on. */
  const readLatest = useCallback(async () => {
    // Whoever asks at the same time gets the same answer.
    readingRef.current ??= getLatest().finally(() => {
      readingRef.current = null;
    });
    const stored = await readingRef.current;
    const shown = latestRef.current;
    const lastOrdinal = messageOrdinal(stored.messages.at(-1)?.id ?? "") ?? 0;
    const hasMovedOn =
      stored.sessionId !== shown.sessionId || lastOrdinal > (messagePositions(shown.messages).at(-1) ?? 0);
    // A reconnect can read a partial reply while its run is still active.
    // Caching it as complete would mask every later delta and tool call at that ordinal.
    if (!hasMovedOn && !stored.isRunActive) {
      const whole = stored.messages;
      setHistory((current) => ({ ...current, messages: withWholeMessages(current.messages, whole), whole }));
    }
    return { ...stored, hasMovedOn };
  }, [getLatest]);

  /** Completes the last reply in place, or loads the conversation again when it has moved on. */
  const catchUp = useCallback(async () => {
    const stored = await readLatest().catch(() => null);
    if (stored === null || stored.hasMovedOn) reopen();
  }, [readLatest, reopen]);

  /**
   * Completes the last reply too, and tells how its run ended. "goesOn" when
   * there is more than this page knows of, "unknown" when the server does not answer.
   */
  const readLastRun = useCallback(async (): Promise<"completed" | "goesOn" | "unfinished" | "unknown"> => {
    const stored = await readLatest().catch(() => null);
    if (stored === null) return "unknown";
    if (stored.hasMovedOn || stored.isRunActive) return "goesOn";
    return stored.lastRunStatus === "completed" ? "completed" : "unfinished";
  }, [readLatest]);

  return { messages, loadingOlder, loadOlder, catchUp, readLastRun };
}
