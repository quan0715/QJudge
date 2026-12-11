import { useEffect, useId, useRef, useState } from "react";
import { OverflowMenuHorizontal } from "@carbon/icons-react";
import styles from "../results/StatusMenu.module.scss";
import own from "./MoreMenu.module.scss";

export type MoreAction = { key: string; label: string; disabled?: boolean; onSelect(): void };

/** A square header tool that opens to the page's rare actions, so none of them competes with the page's one button. */
export function MoreMenu({ label, actions }: { label: string; actions: MoreAction[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  if (actions.length === 0) return null;
  return (
    <div ref={root} className={styles.root} onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} type="button" data-navigation="" className={[styles.trigger, own.trigger].join(" ")} aria-label={label}
        aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((previous) => !previous)}>
        <OverflowMenuHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} role="menu" aria-label={label} className={styles.panel}>
          {actions.map((action) => (
            <button key={action.key} type="button" role="menuitem" className={styles.action} disabled={action.disabled} onClick={() => {
              setOpen(false);
              action.onSelect();
            }}>{action.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
