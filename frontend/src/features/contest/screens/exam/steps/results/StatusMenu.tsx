import type { ReactNode } from "react";
import { useActionMenu } from "../useActionMenu";
import { ChevronDown } from "@carbon/icons-react";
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
  const { open, close, panelId, rootProps, triggerProps } = useActionMenu();
  return (
    <div {...rootProps} className={styles.root}>
      <button {...triggerProps} type="button" className={styles.trigger} aria-label={label}>
        {children}
        <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
      </button>
      {open && (
        <div id={panelId} className={styles.panel}>
          <button type="button" className={styles.action} disabled={disabled} onClick={() => {
            close();
            onAction();
          }}>{actionLabel}</button>
        </div>
      )}
    </div>
  );
}
