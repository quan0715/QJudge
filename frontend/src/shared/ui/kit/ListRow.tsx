import type { ReactNode } from "react";
import { ChevronRight } from "@carbon/icons-react";
import { Numeral } from "./Numeral";
import styles from "./ListRow.module.scss";

type ListRowProps = {
  month: string;
  day: string;
  leading?: ReactNode;
  title: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  trailingInteractive?: boolean;
  showChevron?: boolean;
  highlight?: boolean;
  onOpen: () => void;
};

export function ListRow({
  month,
  day,
  leading,
  title,
  meta,
  trailing,
  trailingInteractive = false,
  showChevron = false,
  highlight,
  onOpen,
}: ListRowProps) {
  const body = (
    <>
      <span className={styles.date}>
        <span className={styles.month}>{month}</span>
        <Numeral value={day} size="sm" />
      </span>
      {leading && <span className={styles.leading}>{leading}</span>}
      <span className={styles.content}>
        <span className={styles.title}>{title}</span>
        {meta != null && <span className={styles.meta}>{meta}</span>}
      </span>
    </>
  );

  const trailingNode =
    trailing != null || showChevron ? (
      <span className={styles.trailing}>
        {trailing}
        {showChevron && <ChevronRight size={14} className={styles.chevron} aria-hidden="true" />}
      </span>
    ) : null;

  if (trailingInteractive) {
    return (
      <div
        className={styles.row}
        data-exam-row=""
        data-interactive-trailing=""
        data-hover-scope=""
        data-highlight={highlight || undefined}
      >
        <button type="button" className={styles.mainButton} aria-label={title} onClick={onOpen}>
          {body}
        </button>
        {trailingNode}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={styles.row}
      data-exam-row=""
      data-hover-scope=""
      data-highlight={highlight || undefined}
      aria-label={title}
      onClick={onOpen}
    >
      {body}
      {trailingNode}
    </button>
  );
}
