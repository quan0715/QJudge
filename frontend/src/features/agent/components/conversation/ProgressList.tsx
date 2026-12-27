import { useTranslation } from "react-i18next";
import type { TodoListItemStatus } from "@/shared/ai/todoSummary";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import type { ProgressItem } from "../../domain/messageProgress";
import styles from "./Conversation.module.scss";

const STATUS_TONES: Record<TodoListItemStatus, StatusTone> = {
  pending: "neutral",
  in_progress: "accent",
  success: "success",
  fail: "danger",
};

export function ProgressList({ items }: { items: readonly ProgressItem[] }) {
  const { t } = useTranslation("agent");
  if (items.length === 0) return null;
  return (
    <ul className={styles.progress} aria-label={t("progress.label")}>
      {items.map((item) => (
        <li key={item.id}>
          <StatusIndicator iconOnly tone={STATUS_TONES[item.status]}>
            {t(`progress.status.${item.status}`)}
          </StatusIndicator>
          <span>{"step" in item ? t(`progress.step.${item.step}`) : item.label}</span>
        </li>
      ))}
    </ul>
  );
}
