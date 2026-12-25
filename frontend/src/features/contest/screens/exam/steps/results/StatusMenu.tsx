import type { ReactNode } from "react";
import { Button, ChevronDown, Menu } from "@popcornt/ui";
import styles from "./StatusMenu.module.scss";

type StatusMenuProps = {
  /** The status itself, which is also the trigger. */
  children: ReactNode;
  label: string;
  /** The rare action kept out of sight until the status is opened. */
  actionLabel: string;
  disabled?: boolean;
  onAction(): void;
};

/** A status that opens to one rarely used action, so the action never competes with the page. */
export function StatusMenu({ children, label, actionLabel, disabled, onAction }: StatusMenuProps) {
  return (
    <Menu
      label={label}
      items={[{ key: "status", label: actionLabel, disabled, danger: true, onSelect: onAction }]}
      trigger={
        <Button kind="ghost" aria-label={label} className={styles.trigger}>
          {children}
          <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
        </Button>
      }
    />
  );
}
