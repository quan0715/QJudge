import { dayParts } from "./localTime";
import styles from "./DateTime.module.scss";

/** The read-only schedule keeps the same date and weekday format as the shared picker. */
export function DayLabel({ date, locale }: { date: Date; locale: string }) {
  const { day, weekday } = dayParts(date, locale);
  return (
    <span className={styles.day}>
      <span>{day}</span>
      <span className={styles.weekday}>{weekday}</span>
    </span>
  );
}
