import type { ComponentPropsWithoutRef } from "react";
import { DateTimePicker, type CalendarLabels } from "./DateTimePicker";
import { DAY, STEP, clock, daysBetween, inputAt, readWindow } from "./localTime";
import styles from "./DateTime.module.scss";

export type DateTimeRangePickerProps = CalendarLabels & Omit<ComponentPropsWithoutRef<"div">, "onChange"> & {
  /** Local YYYY-MM-DDTHH:mm values. Pass empty strings to start with the calendar. */
  start: string;
  end: string;
  startLabel: string;
  endLabel: string;
  startDateLabel?: string;
  endDateLabel?: string;
  defaultDuration?: number;
  /** Keep the existing end when possible, or move both ends together. */
  preserve?: "end" | "duration";
  nextDayLabel: string;
  formatDuration?: (minutes: number) => string;
  onChange(start: string, end: string): void;
};

/** Both endpoints change atomically. Only a strictly later end can be committed. */
export function DateTimeRangePicker({
  start, end, startLabel, endLabel, startDateLabel, endDateLabel, defaultDuration = 60,
  preserve = "duration", nextDayLabel, formatDuration, onChange, unsetLabel, locale, previousLabel, nextLabel,
  className, ...attrs
}: DateTimeRangePickerProps) {
  const calendar = { unsetLabel, locale, previousLabel, nextLabel };
  const initialLength = Number.isInteger(defaultDuration) && defaultDuration > 0 ? defaultDuration : 60;
  const saved = readWindow(start, end, initialLength);
  const length = saved && saved.end > saved.start ? saved.end - saved.start : initialLength;
  const moveStart = (next: string) => {
    const point = readWindow(next, "", length);
    if (!point) return;
    const keepEnd = preserve === "end" && end > next;
    onChange(next, keepEnd ? end : inputAt(point.day, point.end));
  };
  if (!saved) {
    return <DateTimePicker {...attrs} {...calendar} className={className} label={startLabel}
      dateLabel={startDateLabel} value="" onChange={moveStart} />;
  }

  const finish = end || inputAt(saved.day, saved.end);
  const endDay = finish.split("T")[0];
  const offset = daysBetween(saved.day, endDay) * DAY;
  const range = offset > 0 ? { start: saved.day, end: endDay } : null;
  const rolling = preserve === "duration" && length <= DAY;
  const first = rolling ? (Math.floor(saved.start / STEP) + 1) * STEP : offset;
  const options = Array.from({ length: DAY / STEP }, (_, index) => first + index * STEP)
    .filter((minutes) => minutes > saved.start)
    .map((minutes) => ({
      minutes: minutes - offset,
      label: (rolling && minutes >= DAY ? nextDayLabel + " " : "") + clock(minutes),
      hint: formatDuration?.(minutes - saved.start),
    }));

  const moveEnd = (next: string) => {
    if (next > start) onChange(start, next);
    else if (!next.startsWith(endDay)) onChange(start, inputAt(saved.day, saved.start + 60));
  };
  return (
    <div {...attrs} className={[styles.container, className].filter(Boolean).join(" ")}>
      <div className={styles.line}>
        <DateTimePicker {...calendar} label={startLabel} dateLabel={startDateLabel}
          value={start} range={range} onChange={moveStart} />
        <span className={styles.arrow} aria-hidden="true">→</span>
        <DateTimePicker {...calendar} label={endLabel} dateLabel={endDateLabel} data-end=""
          value={finish} minDay={saved.day} range={range} options={options} onChange={moveEnd} />
      </div>
    </div>
  );
}
