import type { ReactNode } from "react";
import { IconButton } from "@carbon/react";
import { AiLaunch } from "@carbon/icons-react";
import { useCopilotRun } from "@copilot";
import { ThinkingPen } from "@/shared/ui/ThinkingPen";
import { ToolbarSegment } from "@/shared/ui/kit";
import { useRequestCopilot } from "@/features/chatbot/contexts/CopilotDemandContext";
import { useTranslation } from "react-i18next";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import styles from "./AiAssistantNavButton.module.scss";

/**
 * Opens and closes the AI assistant panel. `flush` draws it as a toolbar square; `row` as a
 * sidebar row whose label hides when the sidebar is collapsed.
 */
export function AiAssistantNavButton({
  flush = false,
  row,
}: {
  flush?: boolean;
  row?: { className?: string; compact?: boolean; trailing?: ReactNode };
}) {
  const { t } = useTranslation("common");
  const { right } = useWorkspace();
  const { state } = useCopilotRun();
  const isRunning = state.status === "submitted" || state.status === "streaming";
  // Continue observing an active run when the chat panel is collapsed.
  useRequestCopilot(isRunning);
  const label = t("workspaceTopNav.aiAssistant", "AI 助教");
  if (!right.isAllowed || right.isDisabled) return null;
  const name = isRunning ? `${label} · ${t("action.processing", "處理中")}` : label;

  if (row) {
    return (
      <button
        type="button"
        className={row.className}
        aria-label={name}
        title={row.compact ? name : undefined}
        aria-pressed={right.isOpen}
        aria-busy={isRunning}
        onClick={right.toggle}
      >
        {isRunning ? <ThinkingPen size={20} /> : <AiLaunch size={16} aria-hidden="true" />}
        {!row.compact && <span>{label}</span>}
        {!row.compact && !right.isOpen && row.trailing}
      </button>
    );
  }

  if (flush) {
    return (
      <ToolbarSegment
        square
        className={styles.flush}
        aria-label={name}
        title={name}
        aria-pressed={right.isOpen}
        aria-busy={isRunning}
        onClick={right.toggle}
      >
        {isRunning ? <ThinkingPen size={28} /> : <AiLaunch size={18} aria-hidden="true" />}
      </ToolbarSegment>
    );
  }

  return (
    <IconButton
      kind="ghost"
      size="lg"
      align="bottom"
      label={name}
      onClick={right.toggle}
      isSelected={right.isOpen}
      className={right.isOpen ? styles.active : undefined}
      aria-pressed={right.isOpen}
      aria-busy={isRunning}
    >
      {isRunning ? <ThinkingPen size={32} /> : <AiLaunch size={20} />}
    </IconButton>
  );
}
