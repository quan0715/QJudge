import { SkeletonLine, SkeletonParagraph } from "@/shared/ui/kit";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown } from "@carbon/icons-react";
import { Button } from "@carbon/react";
import {
  useCopilotScroll,
  type CopilotMessage,
  type CopilotMessageListSlotProps,
} from "@copilot";
import { QSlumpMascot, type MascotMood } from "@/shared/ui/mascot";
import { QJudgeChatPresentationContext } from "./qJudgeChatPresentationContext";
import styles from "./MessageList.module.scss";

export function MessageList({
  messages,
  activeSessionId,
  activeSession,
  run,
  messageComponent: MessageComponent,
}: CopilotMessageListSlotProps) {
  const { t } = useTranslation("chatbot");
  const { isComposing } = useContext(QJudgeChatPresentationContext);
  const containerRef = useRef<HTMLDivElement>(null);
  const isLoading =
    activeSession.status === "initializing" ||
    activeSession.status === "loading";

  const isRunning =
    run.status === "submitted" || run.status === "streaming";
  const [celebrating, setCelebrating] = useState(false);
  const [sparkleBurst, setSparkleBurst] = useState(0);
  const sparkleTimerRef = useRef<number | null>(null);
  const prevRunningRef = useRef(isRunning);
  useEffect(() => {
    const wasRunning = prevRunningRef.current;
    prevRunningRef.current = isRunning;
    if (wasRunning && !isRunning && run.status === "ready") {
      const startId = window.setTimeout(() => setCelebrating(true), 0);
      const endId = window.setTimeout(() => setCelebrating(false), 2400);
      return () => {
        window.clearTimeout(startId);
        window.clearTimeout(endId);
      };
    }
    return undefined;
  }, [isRunning, run.status]);

  useEffect(
    () => () => {
      if (sparkleTimerRef.current !== null) {
        window.clearTimeout(sparkleTimerRef.current);
      }
    },
    [],
  );

  const handleMascotEasterEgg = useCallback(() => {
    setSparkleBurst((n) => n + 1);
    if (sparkleTimerRef.current !== null) {
      window.clearTimeout(sparkleTimerRef.current);
    }
    sparkleTimerRef.current = window.setTimeout(() => {
      setSparkleBurst(0);
      sparkleTimerRef.current = null;
    }, 1400);
  }, []);

  const isLookingDown = Boolean(isComposing) && !isRunning && !celebrating;
  const mascotMood: MascotMood = isRunning
    ? "thinking"
    : celebrating
      ? "happy"
      : run.status === "awaiting-approval" ||
          run.status === "awaiting-answer" ||
          isLookingDown
        ? "listening"
        : "daze";

  const displayMessages = useMemo(() => {
    if (messages.length === 0) {
      return [
        {
          id: "__welcome__",
          role: "assistant",
          parts: [{ type: "text", text: t("ui.welcome") }],
          createdAt: new Date(),
        } satisfies CopilotMessage,
      ];
    }
    return messages;
  }, [messages, t]);

  const interactionRevision =
    run.status === "awaiting-approval" || run.status === "awaiting-answer"
      ? `${run.status}:${run.run.id}`
      : null;
  const { scrollToBottom, showScrollButton } = useCopilotScroll({
    containerRef,
    messages,
    activeSessionId,
    loading: isLoading,
    interactionRevision,
  });

  return (
    <div className={styles.wrapper}>
      <div className={styles.mascotTopOverlay} aria-hidden="true">
        <div className={styles.mascotTopBackdrop} />
        <div className={styles.mascotTopStack}>
          {sparkleBurst > 0 && (
            <span
              key={sparkleBurst}
              className={styles.mascotSparkle}
              aria-hidden="true"
            >
              ♥
            </span>
          )}
          <div className={styles.mascotTopSlot}>
            <QSlumpMascot
              mode="panel"
              mood={mascotMood}
              lookingDown={isLookingDown}
              draggableSpin
              onEasterEgg={handleMascotEasterEgg}
            />
          </div>
          <span className={styles.mascotTopName}>
            {t("ui.chatbotTitle", "小米")}
          </span>
        </div>
      </div>

      <div className={styles.list} ref={containerRef}>
        {isLoading ? (
          <MessageListSkeleton />
        ) : (
          displayMessages.map((msg) => (
            <MessageComponent key={msg.id} message={msg} />
          ))
        )}
      </div>

      {showScrollButton && (
        <Button
          kind="secondary"
          size="sm"
          hasIconOnly
          renderIcon={ArrowDown}
          iconDescription={t("ui.scrollToBottom")}
          tooltipPosition="left"
          className={styles.scrollButton}
          onClick={() => scrollToBottom("smooth")}
        />
      )}
    </div>
  );
}

function MessageListSkeleton() {
  return (
    <div className={styles.skeletonStack} aria-hidden="true">
      <div className={styles.skeletonMessage}>
        <div className={styles.skeletonContent}>
          <SkeletonLine width="7rem" />
          <SkeletonParagraph lines={3} />
        </div>
      </div>
      <div className={`${styles.skeletonMessage} ${styles.skeletonMessageRight}`}>
        <div className={styles.skeletonContent}>
          <SkeletonLine width="5rem" />
          <SkeletonParagraph lines={2} />
        </div>
      </div>
      <div className={styles.skeletonMessage}>
        <div className={styles.skeletonContent}>
          <SkeletonLine width="6rem" />
          <SkeletonParagraph lines={4} />
        </div>
      </div>
    </div>
  );
}
