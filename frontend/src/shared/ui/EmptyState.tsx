import type React from "react";
import styles from "./EmptyState.module.scss";

interface EmptyStateProps {
  icon?: React.ComponentType<{ size: number; className?: string }>;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}) => (
  <div className={compact ? `${styles.root} ${styles.compact}` : styles.root}>
    {Icon && <Icon size={28} className={styles.icon} />}
    {title && <p className={styles.title}>{title}</p>}
    {description && <p className={styles.description}>{description}</p>}
    {action && <div className={styles.action}>{action}</div>}
  </div>
);
