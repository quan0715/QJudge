import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "@carbon/icons-react";
import styles from "./Disclosure.module.scss";

type DisclosureProps = {
  /** Names the row for assistive tech, e.g. "第 3 題"; the summary's own text follows it. */
  label: string;
  /** Names the opened panel; defaults to the label. */
  panelLabel?: string;
  summary: ReactNode;
  defaultOpen?: boolean;
  /** The panel; without it the row is plain text, not a button. */
  children?: ReactNode;
};

/**
 * A full-width row that opens a panel under it. The whole row is the hit area: it fills on hover, the chevron
 * at its start turns when open, and the panel shares the row's edges instead of sitting in a card.
 */
export function Disclosure({ label, panelLabel, summary, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const expandable = children != null && children !== false;
  return (
    <div className={styles.root} data-open={(expandable && open) || undefined}>
      {expandable ? (
        <button
          type="button"
          className={styles.summary}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          <span className={styles.srOnly}>{label}</span>
          <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
          {summary}
        </button>
      ) : (
        <div className={styles.summary} data-static="">
          <span className={styles.chevronSpace} aria-hidden="true" />
          {summary}
        </div>
      )}
      {expandable && open && (
        <div id={panelId} className={styles.panel} role="region" aria-label={panelLabel ?? label}>
          {children}
        </div>
      )}
    </div>
  );
}
