import { memo } from "react";
import { useTranslation } from "react-i18next";
import type { CopilotMessage } from "@copilot";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { decisionResults, withSentDecisions, type SentDecision } from "../../domain/decisionResults";
import { approvalHistory, splitMessageSegments } from "../../domain/messageSegments";
import { messageText } from "../../domain/messageText";
import { DecisionNote } from "./DecisionNote";
import styles from "./Conversation.module.scss";

export function TeacherText({ text }: { text: string }) {
  const { t } = useTranslation("agent");
  return (
    <article className={styles.teacher} aria-label={t("you")}>
      {text}
    </article>
  );
}

export function AgentText({ text }: { text: string }) {
  const { t } = useTranslation("agent");
  return (
    <article aria-label={t("name")}>
      <MarkdownRenderer enableMath enableHighlight enableCopy className={styles.markdown}>
        {text}
      </MarkdownRenderer>
    </article>
  );
}

const NOTHING_SENT: readonly SentDecision[] = [];
const NO_LABELS: ReadonlyMap<string, string> = new Map();

interface AgentMessageProps {
  message: CopilotMessage;
  /** Decisions made on this page during this reply. */
  sent?: readonly SentDecision[];
  /** The reply is still being written. */
  isRunning?: boolean;
  /** Question numbers of the open exam, by question. */
  labels?: ReadonlyMap<string, string>;
}

/** One stored message. Decisions made during a reply appear where they were made. */
export const AgentMessage = memo(function AgentMessage({
  message,
  sent = NOTHING_SENT,
  isRunning = false,
  labels = NO_LABELS,
}: AgentMessageProps) {
  const text = messageText(message);
  if (message.role === "user") return <TeacherText text={text} />;

  const decisions = withSentDecisions(approvalHistory(message), sent);
  const history = decisions.map(({ entry }) => entry);
  const results = decisionResults(message, decisions, isRunning);
  return splitMessageSegments(text, history).map((segment, index) => {
    if (segment.kind === "text") return <AgentText key={index} text={segment.text} />;
    const round = history.indexOf(segment.entry);
    const { leftOut } = decisions[round];
    // A comment already says that something was declined.
    const isOnlyDeclined = leftOut.length === 0 && segment.entry.decisions.every(({ type }) => type === "reject");
    return (
      <div key={index} className={styles.round}>
        {segment.message !== null && <TeacherText text={segment.message} />}
        {!(segment.message !== null && isOnlyDeclined) && (
          <DecisionNote result={results[round]} leftOut={leftOut} labels={labels} />
        )}
      </div>
    );
  });
});
