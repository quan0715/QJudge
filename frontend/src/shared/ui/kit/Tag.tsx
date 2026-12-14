import type { ReactNode } from "react";
import { Close } from "@carbon/icons-react";
import styles from "./Tag.module.scss";

type TagProps = {
  className?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "accent";
  children: ReactNode;
  /** Leading mark, such as a location pin. */
  icon?: ReactNode;
  /** Full text shown on hover when the label is cut short. */
  title?: string;
  /** Adds a remove button named `dismissLabel`. */
  onDismiss?: () => void;
  dismissLabel?: string;
};

export function Tag({
  tone = "neutral",
  children,
  icon,
  title,
  onDismiss,
  dismissLabel,
  className,
}: TagProps) {
  const classes = [styles.tag, className].filter(Boolean).join(" ");
  if (!icon && !title && !onDismiss) {
    return (
      <span className={classes} data-tone={tone}>
        {children}
      </span>
    );
  }
  return (
    <span className={classes} data-tone={tone} data-rich="true">
      {icon && <span className={styles.icon}>{icon}</span>}
      <span className={styles.label} title={title}>
        {children}
      </span>
      {onDismiss && (
        <button
          type="button"
          className={styles.dismiss}
          aria-label={dismissLabel}
          title={dismissLabel}
          onClick={onDismiss}
        >
          <Close size={14} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
