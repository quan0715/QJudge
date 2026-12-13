import { useMemo } from "react";
import { OverflowMenu, OverflowMenuItem } from "@carbon/react";
import { Add } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { CopilotSessionSummary } from "@copilot";
import { useSessionRename } from "./useSessionRename";
import styles from "./ChatHistoryPanel.module.scss";

interface ChatHistoryPanelProps {
  sessions: readonly CopilotSessionSummary[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void | Promise<void>;
  onRenameSession: (id: string, name: string) => void | Promise<void>;
  onNewTask?: () => void | Promise<void>;
}

export function ChatHistoryPanel({
  sessions,
  currentSessionId,
  onSelectSession,
  onDeleteSession,
  onRenameSession,
  onNewTask,
}: ChatHistoryPanelProps) {
  const { t } = useTranslation("chatbot");
  const rename = useSessionRename(onRenameSession);
  const orderedSessions = useMemo(
    () => [...sessions].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()),
    [sessions],
  );

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        {onNewTask && (
          <button type="button" className={styles.newTaskAction} onClick={onNewTask}>
            <Add size={16} />
            <span>{t("ui.newTask")}</span>
          </button>
        )}
        <h2 className={styles.heading}>{t("ui.tasks")}</h2>
      </div>

      <div className={styles.list}>
        {orderedSessions.length === 0 && (
          <div className={styles.empty}>{t("ui.noTasks")}</div>
        )}

        {orderedSessions.map((session) => (
          <div
            key={session.id}
            className={`${styles.item} ${session.id === currentSessionId ? styles.active : ""}`}
            onClick={() => onSelectSession(session.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectSession(session.id);
              }
            }}
          >
            {rename.id === session.id ? (
              <input
                className={styles.renameInput}
                aria-label={t("ui.renameTask", "重新命名工作")}
                {...rename.inputProps}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span className={styles.itemName}>
                {session.title || t("ui.defaultTaskTitle", { id: session.id.slice(0, 8) })}
              </span>
            )}

            <OverflowMenu
              size="sm"
              flipped
              className={styles.overflow}
              onClick={(e: React.MouseEvent) => e.stopPropagation()}
            >
              <OverflowMenuItem
                itemText={t("ui.rename")}
                onClick={() => rename.start(session)}
              />
              <OverflowMenuItem
                itemText={t("ui.delete")}
                isDelete
                hasDivider
                onClick={() => onDeleteSession(session.id)}
              />
            </OverflowMenu>
          </div>
        ))}
      </div>
    </div>
  );
}
