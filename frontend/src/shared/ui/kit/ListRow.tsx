import type { ReactNode } from "react";
import { Numeral } from "./Numeral";
import styles from "./ListRow.module.scss";

type ListRowProps = {
  month: string;
  day: string;
  title: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  highlight?: boolean;
  onOpen: () => void;
};

export function ListRow({ month, day, title, meta, trailing, highlight, onOpen }: ListRowProps) {
  return (
    <button type="button" className={styles.row} data-highlight={highlight || undefined} aria-label={title} onClick={onOpen}>
      <span className={styles.date}>
        <span className={styles.month}>{month}</span>
        <Numeral value={day} size="md" />
      </span>
      <span className={styles.content}>
        <span className={styles.title}>{title}</span>
        {meta != null && <span className={styles.meta}>{meta}</span>}
      </span>
      {trailing != null && <span className={styles.trailing}>{trailing}</span>}
    </button>
  );
}
