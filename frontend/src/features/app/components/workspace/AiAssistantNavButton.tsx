import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "@carbon/react";
import { AiLaunch } from "@carbon/icons-react";
import { useCopilotRun } from "@copilot";
import { ThinkingPen } from "@/shared/ui/ThinkingPen";
import { QSlumpMascot } from "@/shared/ui/mascot";
import { ToolbarSegment } from "@/shared/ui/kit";
import { useRequestCopilot } from "@/features/chatbot/contexts/CopilotDemandContext";
import { useTranslation } from "react-i18next";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import styles from "./AiAssistantNavButton.module.scss";

/**
 * Opens and closes the AI assistant panel ("小米"). Always displays the 3D 小米
 * avatar inside the trigger regardless of whether the panel is open or collapsed.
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
  const [hovered, setHovered] = useState(false);
  const flushButtonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const el = flushButtonRef.current;
    if (!el) return;
    const onEnter = () => setHovered(true);
    const onLeave = () => setHovered(false);
    el.addEventListener("mouseenter", onEnter);
    el.addEventListener("mouseleave", onLeave);
    return () => {
      el.removeEventListener("mouseenter", onEnter);
      el.removeEventListener("mouseleave", onLeave);
    };
  }, [flush]);
  const isRunning = state.status === "submitted" || state.status === "streaming";
  // Continue observing an active run when the chat panel is collapsed.
  useRequestCopilot(isRunning);
  const label = t("workspaceTopNav.aiAssistant", "小米");
  if (!right.isAllowed || right.isDisabled) return null;
  const name = isRunning ? `${label} · ${t("action.processing", "處理中")}` : label;

  const avatarMood = isRunning ? "thinking" : right.isOpen ? "listening" : "daze";
  const renderAvatar = (fallback: ReactNode, compact = false) => (
    <div className={compact ? styles.avatarIconCompact : styles.avatarIcon}>
      <QSlumpMascot
        mode="avatar"
        mood={avatarMood}
        hovered={hovered}
        interactive={false}
        fallback={fallback}
      />
    </div>
  );

  if (row) {
    const fallbackIcon = isRunning ? (
      <ThinkingPen size={20} />
    ) : (
      <AiLaunch size={16} aria-hidden="true" />
    );

    return (
      <button
        type="button"
        className={row.className}
        aria-label={name}
        title={row.compact ? name : undefined}
        aria-pressed={right.isOpen}
        aria-busy={isRunning}
        onClick={right.toggle}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {renderAvatar(fallbackIcon)}
        {!row.compact && <span>{label}</span>}
        {!row.compact && !right.isOpen && row.trailing}
      </button>
    );
  }

  if (flush) {
    const fallbackIcon = isRunning ? (
      <ThinkingPen size={28} />
    ) : (
      <AiLaunch size={18} aria-hidden="true" />
    );

    return (
      <ToolbarSegment
        square
        buttonRef={flushButtonRef}
        className={styles.flush}
        aria-label={name}
        title={name}
        aria-pressed={right.isOpen}
        aria-busy={isRunning}
        onClick={right.toggle}
      >
        {renderAvatar(fallbackIcon, true)}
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
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      isSelected={right.isOpen}
      className={right.isOpen ? styles.active : undefined}
      aria-pressed={right.isOpen}
      aria-busy={isRunning}
    >
      {renderAvatar(
        isRunning ? <ThinkingPen size={32} /> : <AiLaunch size={20} />,
        true,
      )}
    </IconButton>
  );
}
