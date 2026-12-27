import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, StatusIndicator, Time } from "@/shared/ui/kit";
import { TeacherText } from "./AgentMessage";
import styles from "./Conversation.module.scss";

interface WaitingMessageProps {
  text: string;
  isSending: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onTakeBack(): void;
}

/** What the teacher said while the agent was busy; it goes out by itself. */
export function WaitingMessage({ text, isSending, inputRef, onTakeBack }: WaitingMessageProps) {
  const { t } = useTranslation("agent");
  const ownRef = useRef<HTMLDivElement>(null);

  // The focus would be lost with the button, which goes when the message goes out or comes back.
  useLayoutEffect(() => {
    const own = ownRef.current;
    const keepFocus = () => {
      if (own?.contains(document.activeElement)) inputRef.current?.focus();
    };
    if (isSending) keepFocus();
    return keepFocus;
  }, [inputRef, isSending]);

  return (
    <div ref={ownRef} className={styles.waiting}>
      <TeacherText text={text} />
      <div className={styles.waitingState}>
        <StatusIndicator icon={Time}>{t("queue.waiting")}</StatusIndicator>
        <Button kind="ghost" size="sm" disabled={isSending} onClick={onTakeBack}>
          {t("queue.takeBack")}
        </Button>
      </div>
    </div>
  );
}

interface WaitingNoticeProps {
  queued: string | null;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * Says once that a message has begun to wait, and keeps the focus in the input
 * then. Must always be there: a live region that appears with its text is not
 * read out. A page that takes another one's place does neither again.
 */
export function WaitingNotice({ queued, inputRef }: WaitingNoticeProps) {
  const { t } = useTranslation("agent");
  const [seen, setSeen] = useState({ queued, isNew: false });
  if (seen.queued !== queued) setSeen({ queued, isNew: queued !== null });

  useLayoutEffect(() => {
    const input = inputRef.current;
    const focused = document.activeElement;
    // It can begin to wait a moment after it was sent; the teacher may be elsewhere by then.
    const isElsewhere = focused !== null && focused !== document.body && !input?.form?.contains(focused);
    if (seen.isNew && !isElsewhere) input?.focus();
  }, [inputRef, seen]);

  return (
    <span role="status" className={styles.announcement}>
      {seen.isNew ? t("queue.announcement") : ""}
    </span>
  );
}
