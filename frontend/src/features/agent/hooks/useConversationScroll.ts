import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useCopilotScroll, type UseCopilotScrollParams } from "@copilot";
import type { MessageQueueState } from "./useMessageQueue";

const TOP_THRESHOLD = 80;
const END_THRESHOLD = 150;

interface UseConversationScrollParams extends UseCopilotScrollParams {
  containerRef: RefObject<HTMLElement | null>;
  /** How many rows stand below the messages' own text; these can come long after it. */
  extraRows: number;
  queue: Pick<MessageQueueState, "queued" | "isSending">;
  onReachTop(): void;
}

/**
 * Follows the end of the conversation, and keeps the message being read in
 * place when older ones appear above it. Elements carry the message ids as
 * `data-message-id`.
 */
export function useConversationScroll({
  extraRows,
  queue: { queued, isSending },
  onReachTop,
  ...params
}: UseConversationScrollParams) {
  const { containerRef, messages } = params;
  const atTopRef = useRef(false);
  const atEndRef = useRef(true);
  const widthRef = useRef<number | null>(null);
  const previousRowsRef = useRef(extraRows);
  const firstId = messages[0]?.id ?? null;
  const previousFirstRef = useRef(firstId);

  // The shared hook goes to the end when the last teacher message has a new id. It
  // should when the teacher says something, also something that has to wait, but not
  // when that goes out by itself later: the teacher may be reading by then.
  const lastSaidId = messages.filter(({ role }) => role === "user").at(-1)?.id ?? null;
  const [said, setSaid] = useState({ lastSaidId, queued, times: 0 });
  if (said.lastSaidId !== lastSaidId || said.queued !== queued) {
    const isNew = !isSending && (said.lastSaidId !== lastSaidId || queued !== null);
    setSaid({ lastSaidId, queued, times: isNew ? said.times + 1 : said.times });
  }
  const followed = useMemo(
    () => messages.map((message) => (message.role === "user" ? { ...message, id: `said-${said.times}` } : message)),
    [messages, said.times],
  );
  const scroll = useCopilotScroll({ ...params, messages: followed });

  // Switching between the paper and a narrow chat reflows the entire history.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    widthRef.current = container.clientWidth;
    const observer = new ResizeObserver(() => {
      widthRef.current = container.clientWidth;
      if (atEndRef.current) container.scrollTop = container.scrollHeight;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  useLayoutEffect(() => {
    const previous = previousFirstRef.current;
    previousFirstRef.current = firstId;
    const container = containerRef.current;
    if (!container || previous === null || previous === firstId) return;
    const items = [...container.querySelectorAll<HTMLElement>("[data-message-id]")];
    const read = items.find((item) => item.dataset.messageId === previous);
    if (read) container.scrollTop += read.offsetTop - items[0].offsetTop;
  }, [containerRef, firstId]);

  useLayoutEffect(() => {
    const isMore = extraRows > previousRowsRef.current;
    previousRowsRef.current = extraRows;
    const container = containerRef.current;
    if (container && isMore && atEndRef.current) container.scrollTop = container.scrollHeight;
  }, [containerRef, extraRows]);

  return {
    ...scroll,
    onScroll() {
      const container = containerRef.current;
      if (!container) return;
      // A pending scroll event can arrive between two layout passes, before
      // ResizeObserver sees the new pane width. Keep the previous reading position.
      if (widthRef.current !== null && widthRef.current !== container.clientWidth) return;
      atEndRef.current =
        container.scrollHeight - container.scrollTop - container.clientHeight <= END_THRESHOLD;
      const atTop = container.scrollTop < TOP_THRESHOLD;
      if (atTop && !atTopRef.current) onReachTop();
      atTopRef.current = atTop;
    },
  };
}
