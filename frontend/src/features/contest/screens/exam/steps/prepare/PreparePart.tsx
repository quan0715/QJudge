import { useId, type ReactNode } from "react";
import { Edit } from "@carbon/icons-react";
import styles from "./PreparePart.module.scss";

type PreparePartProps = {
  title: string;
  /** A way to change this part, such as a link to the tab that edits it. */
  action?: ReactNode;
  children: ReactNode;
};

/** One part of a tab as a row of a spec sheet: its name on the left, its content on the right. */
export function PreparePart({ title, action, children }: PreparePartProps) {
  const titleId = useId();
  return (
    <section className={styles.part} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.partTitle}>{title}</h2>
      <div className={styles.partBody}>{children}</div>
      {action && <div className={styles.partAction}>{action}</div>}
    </section>
  );
}

/** A part's edit action as a square icon button that shows when the part is hovered or focused. */
export function PartEditButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button type="button" data-navigation="" className={styles.editButton} aria-label={label} title={label} onClick={onClick}>
      <Edit size={16} aria-hidden="true" />
    </button>
  );
}
