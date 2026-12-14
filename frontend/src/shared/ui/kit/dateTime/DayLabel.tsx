import { FlipText } from "./FlipText";
import { dayParts } from "./localTime";
import styles from "./DateTime.module.scss";

/** The day in the window's figures, the weekday small beside it; the editor and its summary write a day the same way. */
export function DayLabel({ date, locale, flip }: { date: Date; locale: string; flip?: boolean }) {
  const { day, weekday } = dayParts(date, locale);
  return (
    <span className={styles.day}>
      {flip ? <FlipText text={day} /> : <span>{day}</span>}
      <span className={styles.weekday}>{weekday}</span>
    </span>
  );
}
