import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import styles from "./ExamRow.module.scss";

export interface ExamRowProps {
  dateMs: number | null;
  title: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  /** Share of the bar to fill, 0..1. */
  progress?: number;
  onClick?: () => void;
}

export const ExamRow: React.FC<ExamRowProps> = ({
  dateMs,
  title,
  meta,
  trailing,
  progress,
  onClick,
}) => {
  const { i18n } = useTranslation("classroom");
  const date = dateMs === null ? null : new Date(dateMs);
  const month = date
    ? new Intl.DateTimeFormat(i18n.language || "zh-TW", { month: "short" }).format(date)
    : null;

  return (
    <li className={styles.row} data-exam-row="">
      <div className={styles.date} aria-hidden={date ? undefined : true}>
        {date ? (
          <>
            <span className={styles.month}>{month}</span>
            <span className={styles.day}>{date.getDate()}</span>
          </>
        ) : (
          <span className={styles.day}>—</span>
        )}
      </div>
      <div className={styles.body}>
        {onClick ? (
          <button type="button" className={styles.title} onClick={onClick}>
            {title}
          </button>
        ) : (
          <span className={styles.title}>{title}</span>
        )}
        {meta ? <span className={styles.meta}>{meta}</span> : null}
        {progress !== undefined ? (
          <span className={styles.bar} aria-hidden="true">
            <span
              className={styles.barFill}
              style={{ width: `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%` }}
            />
          </span>
        ) : null}
      </div>
      {trailing ? <div className={styles.trailing}>{trailing}</div> : null}
    </li>
  );
};

export const ExamRowList: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ul className={styles.list}>{children}</ul>
);
