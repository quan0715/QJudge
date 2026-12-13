import { useActionMenu } from "../useActionMenu";
import { OverflowMenuHorizontal } from "@carbon/icons-react";
import styles from "../results/StatusMenu.module.scss";
import own from "./MoreMenu.module.scss";

export type MoreAction = { key: string; label: string; disabled?: boolean; onSelect(): void };

/** A square header tool that opens to the page's rare actions, so none of them competes with the page's one button. */
export function MoreMenu({ label, actions }: { label: string; actions: MoreAction[] }) {
  const { open, close, panelId, rootProps, triggerProps } = useActionMenu();
  if (actions.length === 0) return null;
  return (
    <div {...rootProps} className={styles.root}>
      <button {...triggerProps} type="button" data-navigation="" className={[styles.trigger, own.trigger].join(" ")}
        aria-label={label} aria-haspopup="menu">
        <OverflowMenuHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} role="menu" aria-label={label} className={styles.panel}>
          {actions.map((action) => (
            <button key={action.key} type="button" role="menuitem" className={styles.action} disabled={action.disabled} onClick={() => {
              close();
              action.onSelect();
            }}>{action.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
