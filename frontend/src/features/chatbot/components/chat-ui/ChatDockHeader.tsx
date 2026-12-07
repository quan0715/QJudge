import { useEffect, useRef, useState } from "react";
import { Add, Close, OverflowMenuHorizontal } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { CopilotSessionSummary } from "@copilot";
import { SkeletonLine, Switcher, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import styles from "./ChatDockHeader.module.scss";

export interface ChatDockHeaderProps {
  loading?: boolean;
  title?: string;
  sessions: readonly CopilotSessionSummary[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  onClose?: () => void;
}

/**
 * The docked panel's controls. They sit in the shell's top bar, right of a full-height rule at
 * the centre of the gutter, so the bar reads as one row and the panel needs no header of its own.
 */
export function ChatDockHeader({
  loading = false,
  title,
  sessions,
  currentSessionId,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onDeleteSession,
  onClose,
}: ChatDockHeaderProps) {
  const { t } = useTranslation("chatbot");
  const [renaming, setRenaming] = useState<string | null>(null);
  const label = title || t("ui.chatbotTitle", "AI 助教");
  const renameRef = useRef<HTMLInputElement>(null);
  const isRenaming = renaming !== null;

  // The menu hands focus back to its trigger as it closes; take it after that, not before.
  useEffect(() => {
    if (!isRenaming) return;
    const frame = requestAnimationFrame(() => renameRef.current?.select());
    return () => cancelAnimationFrame(frame);
  }, [isRenaming]);

  const finishRename = (save: boolean) => {
    const next = renaming?.trim();
    if (save && currentSessionId && next) onRenameSession(currentSessionId, next);
    setRenaming(null);
  };

  return (
    <div className={styles.header} role="toolbar" aria-label={t("ui.chatbotTitle", "AI 助教")}>
      {loading ? (
        <span className={styles.skeleton} data-testid="chat-title-skeleton"><SkeletonLine width="8rem" /></span>
      ) : isRenaming ? (
        <input
          ref={renameRef}
          className={styles.rename}
          aria-label={t("ui.renameChat", "重新命名對話")}
          value={renaming}
          onChange={(event) => setRenaming(event.target.value)}
          onBlur={() => finishRename(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") finishRename(true);
            if (event.key === "Escape") finishRename(false);
          }}
        />
      ) : sessions.length === 0 ? (
        <span className={styles.plainTitle}>{label}</span>
      ) : (
        <span className={styles.title}>
          <Switcher
            label={label}
            items={sessions.slice(0, 15).map((session) => ({
              id: session.id,
              label: session.title || t("ui.chatbotTitle", "AI 助教"),
              current: session.id === currentSessionId,
            }))}
            onSelect={onSelectSession}
          />
        </span>
      )}
      <ToolbarSpacer />
      <ToolbarSegment
        square
        aria-label={t("ui.newChat", "新對話")}
        title={t("ui.newChat", "新對話")}
        onClick={() => {
          setRenaming(null);
          onNewChat();
        }}
      >
        <Add size={18} aria-hidden="true" />
      </ToolbarSegment>
      {currentSessionId && (
        <Switcher
          label={t("ui.moreOptions", "對話選項")}
          icon={<OverflowMenuHorizontal size={18} aria-hidden="true" />}
          align="end"
          items={[
            { id: "rename", label: t("ui.rename", "重新命名") },
            { id: "delete", label: t("ui.delete", "刪除") },
          ]}
          onSelect={(id) => {
            if (id === "rename") setRenaming(title ?? "");
            else onDeleteSession(currentSessionId);
          }}
        />
      )}
      {onClose && (
        <ToolbarSegment square aria-label={t("ui.close", "關閉")} title={t("ui.close", "關閉")} onClick={onClose}>
          <Close size={18} aria-hidden="true" />
        </ToolbarSegment>
      )}
    </div>
  );
}
