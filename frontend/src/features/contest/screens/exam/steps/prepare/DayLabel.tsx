import { FlipText } from "./FlipText";
import styles from "./ScheduleEditor.module.scss";

/** A day as its month and day figures, and its weekday as a word. */
export function dayParts(date: Date, locale: string) {
  return {
    day: new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(date),
    weekday: new Intl.DateTimeFormat(locale, { weekday: "short" }).format(date),
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** A time of day on the 24-hour clock, as the window's figures show it. */
export const clockOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** A moment in a sentence, written as the figures write it: 12/11 週五 00:17. */
export function momentText(iso: string, locale: string) {
  const date = new Date(iso);
  const { day, weekday } = dayParts(date, locale);
  return `${day} ${weekday} ${clockOf(date)}`;
}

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
