import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

export interface CopilotScrollMessage {
  id: string;
  role: "user" | "assistant" | "system";
}

export interface UseCopilotScrollParams {
  containerRef: RefObject<HTMLElement | null>;
  messages: readonly CopilotScrollMessage[];
  activeSessionId: string | null;
  loading: boolean;
  interactionRevision?: number | string | null;
  nearBottomThreshold?: number;
  showButtonThreshold?: number;
}

export interface UseCopilotScrollResult {
  scrollToBottom(behavior?: ScrollBehavior): void;
  showScrollButton: boolean;
}

export function useCopilotScroll({
  containerRef,
  messages,
  activeSessionId,
  loading,
  interactionRevision,
  nearBottomThreshold = 150,
  showButtonThreshold = 300,
}: UseCopilotScrollParams): UseCopilotScrollResult {
  const [showScrollButton, setShowScrollButton] = useState(false);
  const lastUserMessageIdRef = useRef<string | null>(null);
  // A reader who opens a step inside the conversation is reading it: the stream stops pulling
  // the view to the bottom until they scroll back down or send the next message.
  const followRef = useRef(true);
  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      const container = containerRef.current;
      if (container) container.scrollTo({ top: container.scrollHeight, behavior });
    },
    [containerRef],
  );
  const scheduleScrollToBottom = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      requestAnimationFrame(() => {
        scrollToBottom(behavior);
        requestAnimationFrame(() => scrollToBottom(behavior));
      });
    },
    [scrollToBottom],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleScroll = () => {
      const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
      setShowScrollButton(distance > showButtonThreshold);
      if (distance <= 1) followRef.current = true;
    };
    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("[aria-expanded]")) {
        followRef.current = false;
      }
    };
    container.addEventListener("scroll", handleScroll);
    container.addEventListener("click", handleClick);
    return () => {
      container.removeEventListener("scroll", handleScroll);
      container.removeEventListener("click", handleClick);
    };
  }, [containerRef, showButtonThreshold]);

  useLayoutEffect(() => {
    scheduleScrollToBottom("auto");
  }, [activeSessionId, loading, scheduleScrollToBottom]);

  useLayoutEffect(() => {
    if (interactionRevision == null || loading) return;
    scheduleScrollToBottom("auto");
  }, [interactionRevision, loading, scheduleScrollToBottom]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    const userJustSent = !!lastUser && lastUser.id !== lastUserMessageIdRef.current;
    lastUserMessageIdRef.current = lastUser?.id ?? null;
    if (userJustSent) followRef.current = true;
    const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
    if (userJustSent || (followRef.current && distance < nearBottomThreshold)) {
      scheduleScrollToBottom("smooth");
    }
  }, [containerRef, messages, nearBottomThreshold, scheduleScrollToBottom]);

  return { scrollToBottom, showScrollButton };
}
