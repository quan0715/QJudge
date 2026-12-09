import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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

  return (
    <div ref={root} className={styles.root} onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} type="button" className={styles.trigger} aria-label={label} aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen((previous) => !previous)}>
        {children}
        <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
      </button>
      {open && (
        <div id={panelId} className={styles.panel}>
          <button type="button" className={styles.action} disabled={disabled} onClick={() => {
            setOpen(false);
            onAction();
          }}>{actionLabel}</button>
        </div>
      )}
    </div>
  );
}
