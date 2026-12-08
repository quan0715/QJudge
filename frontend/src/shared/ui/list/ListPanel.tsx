import type { AriaAttributes, ReactNode } from "react";
import styles from "./ListPanel.module.scss";

// ─── Helpers ────────────────────────────────────────────────
const cx = (...classes: (string | false | undefined | null)[]) =>
  classes.filter(Boolean).join(" ");

// ─── ListPanel ──────────────────────────────────────────────
export const ListPanel = ({
  children,
  header,
  footer,
  className,
  scrollAreaClassName,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
  scrollAreaClassName?: string;
}) => (
  <div className={cx(styles.panel, className)}>
    {header}
    <div className={cx(styles.scrollArea, scrollAreaClassName)}>{children}</div>
    {footer}
  </div>
);

// ─── ListHeader ─────────────────────────────────────────────
export const ListHeader = ({
  title,
  action,
  className,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
}) => (
  <div className={cx(styles.header, className)}>
    <span className={styles.headerTitle}>{title}</span>
    {action}
  </div>
);

// ─── ListFooter ─────────────────────────────────────────────
export const ListFooter = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx(styles.footer, className)}>{children}</div>
);

// ─── ListItem ───────────────────────────────────────────────
interface ListItemProps {
  children: ReactNode;
  /** Marks the primary action as moving between items rather than changing them. */
  navigates?: boolean;
  secondaryAction?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  ariaCurrent?: AriaAttributes["aria-current"];
  danger?: boolean;
  size?: "default" | "compact";
  asButton?: boolean;
  onClick?: () => void;
  className?: string;
  /** E2E / automation hook */
  testId?: string;
}

export const ListItem = ({
  children,
  secondaryAction,
  active = false,
  disabled = false,
  ariaCurrent,
  danger = false,
  size = "default",
  asButton = false,
  onClick,
  className,
  testId,
  navigates = false,
}: ListItemProps) => {
  const navigation = navigates ? "" : undefined;
  const cls = cx(
    styles.item,
    active && styles.itemActive,
    danger && styles.itemDanger,
    size === "compact" && styles.itemCompact,
    className,
  );

  if (secondaryAction) {
    return (
      <div
        className={cx(cls, styles.itemComposite)}
        data-testid={testId}
      >
        {asButton || onClick ? (
          <button
            type="button"
            className={styles.itemPrimaryAction}
            disabled={disabled}
            aria-current={ariaCurrent}
            data-navigation={navigation}
            onClick={onClick}
          >
            {children}
          </button>
        ) : (
          <div className={styles.itemPrimaryAction}>{children}</div>
        )}
        <div className={styles.itemSecondaryAction}>{secondaryAction}</div>
      </div>
    );
  }

  if (asButton || onClick) {
    return (
      <button type="button" disabled={disabled} className={cls} aria-current={ariaCurrent} data-navigation={navigation} onClick={onClick} data-testid={testId}>
        {children}
      </button>
    );
  }

  return (
    <div className={cls} data-testid={testId}>
      {children}
    </div>
  );
};

// ─── Slot Primitives ────────────────────────────────────────
interface SlotProps {
  children: ReactNode;
  className?: string;
}

export const ListItemLeading = ({ children, className }: SlotProps) => (
  <div className={cx(styles.leading, className)}>{children}</div>
);

export const ListItemContent = ({ children, className }: SlotProps) => (
  <div className={cx(styles.content, className)}>{children}</div>
);

export const ListItemTitle = ({ children, className }: SlotProps) => (
  <div className={cx(styles.title, className)}>{children}</div>
);

export const ListItemMeta = ({ children, className }: SlotProps) => (
  <div className={cx(styles.meta, className)}>{children}</div>
);

export const ListItemTrailing = ({ children, className }: SlotProps) => (
  <div className={cx(styles.trailing, className)}>{children}</div>
);
