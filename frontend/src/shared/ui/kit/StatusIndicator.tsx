import type { ComponentType, ReactNode } from "react";
import { CheckmarkFilled, CircleDash, ErrorFilled, InProgress, WarningAltFilled } from "@carbon/icons-react";
import styles from "./StatusIndicator.module.scss";

/**
 * The one status palette (see the status block in tokens.scss): neutral waits, accent is in progress,
 * success is settled, warning asks for action, danger failed or is blocked. Only the icon carries the colour.
 */
export type StatusTone = "neutral" | "success" | "warning" | "danger" | "accent";

export type StatusIcon = ComponentType<{ size?: number; "aria-hidden"?: boolean }>;

/** A domain state on the palette: its tone, and an icon when the tone's default would say less. */
export type StatusSpec = { tone: StatusTone; icon?: StatusIcon };

const TONE_ICON: Record<StatusTone, StatusIcon> = {
  neutral: CircleDash,
  accent: InProgress,
  success: CheckmarkFilled,
  warning: WarningAltFilled,
  danger: ErrorFilled,
};

type StatusIndicatorProps = {
  tone?: StatusTone;
  icon?: StatusIcon;
  /** Icon only: the label becomes its accessible name and tooltip; without a label the icon is decorative (the row says it). */
  iconOnly?: boolean;
  children?: ReactNode;
};

/** A state as a coloured icon beside its label: the icon makes states scannable, the label says which. */
export function StatusIndicator({ tone = "neutral", icon, iconOnly = false, children }: StatusIndicatorProps) {
  const Icon = icon ?? TONE_ICON[tone];
  if (iconOnly) {
    const label = typeof children === "string" ? children : undefined;
    return (
      <span className={styles.status} data-status-tone={tone} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} title={label}>
        <Icon size={16} aria-hidden />
      </span>
    );
  }
  return (
    <span className={styles.status} data-status-tone={tone}>
      <Icon size={16} aria-hidden />
      <span className={styles.label} data-status-label="">{children}</span>
    </span>
  );
}
