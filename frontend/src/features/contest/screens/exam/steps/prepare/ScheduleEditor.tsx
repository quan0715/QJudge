import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Calendar } from "@/shared/ui/kit";
import styles from "./ScheduleEditor.module.scss";

type ScheduleEditorProps = {
  /** Local date-times as YYYY-MM-DDTHH:mm, or "" while unset. */
  startInput: string;
  endInput: string;
  invalid: boolean;
  /** Saves both ends at once, so the window never passes through a broken state. */
  onWindow(start: string, end: string): void;
};

const DAY = 24 * 60;
const STEP = 5;
const DEFAULT_START = 9 * 60;
const DEFAULT_LENGTH = 90;
const pad = (value: number) => String(value).padStart(2, "0");

const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateOf = (key: string, minutes = 0) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 0, minutes);
};
/** A day plus minutes from its midnight, as a local input value; minutes past midnight roll into later days. */
const inputAt = (key: string, minutes: number) => {
  const date = dateOf(key, minutes);
  return `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
const daysBetween = (from: string, to: string) => Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000);
const shiftDays = (key: string, days: number) => {
  const date = dateOf(key);
  date.setDate(date.getDate() + days);
  return dayKey(date);
};

/** Reads a typed time such as 8:05, 08:05 or 0805 as minutes from midnight. */
function parseClock(text: string): number | null {
  const match = text.trim().match(/^(\d{1,2}):(\d{1,2})$/) ?? text.trim().match(/^(\d{2})(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** The window as the start's day and both ends in minutes from that day's midnight. */
function readWindow(startInput: string, endInput: string) {
  if (!startInput) return null;
  const [day, time] = startInput.split("T");
  const start = parseClock(time ?? "") ?? 0;
  if (!endInput) return { day, start, end: start + DEFAULT_LENGTH };
  const [endDay, endTime] = endInput.split("T");
  return { day, start, end: daysBetween(day, endDay) * DAY + (parseClock(endTime ?? "") ?? 0) };
}

type TimeFieldProps = {
  label: string;
  earlier: string;
  later: string;
  minutes: number;
  /** Whether moving five minutes earlier stays valid. */
  canEarlier: boolean;
  /** Takes a new time of day; returns nothing, and a time it refuses leaves the field as it was. */
  onTime(minutes: number): void;
  onStep(by: number): void;
};

/** A time of day typed or stepped five minutes at a time. */
function TimeField({ label, earlier, later, minutes, canEarlier, onTime, onStep }: TimeFieldProps) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const next = parseClock(text);
    setText(null);
    if (next !== null && next !== minutes % DAY) onTime(next);
  };
  return (
    <div className={styles.time}>
      <button type="button" className={styles.stepper} aria-label={earlier} disabled={!canEarlier} onClick={() => onStep(-STEP)}>−</button>
      <input className={styles.timeInput} aria-label={label} inputMode="numeric" value={text ?? clock(minutes % DAY)}
        onChange={(event) => setText(event.target.value)} onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setText(null);
        }} />
      <button type="button" className={styles.stepper} aria-label={later} onClick={() => onStep(STEP)}>+</button>
    </div>
  );
}

type DateFieldProps = {
  label: string;
  /** The picked day as YYYY-MM-DD, or "" while unset. */
  value: string;
  text: string;
  min?: string;
  range: { start: string; end: string } | null;
  onPick(day: string): void;
};

/** A date shown as a button that opens a month calendar under it; picking a day, Escape or a click elsewhere closes it. */
function DateField({ label, value, text, min, range, onPick }: DateFieldProps) {
  const { t, i18n } = useTranslation("contest");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className={styles.dateField}>
      <button type="button" className={styles.dateButton} aria-haspopup="dialog" aria-expanded={open}
        aria-label={label + " " + text} onClick={() => setOpen(!open)}>
        {text}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={styles.popover}>
          <Calendar label={label} locale={i18n.language} value={value || null} min={min}
            previousLabel={t("examWorkspace.prepare.path.previousMonth", "上個月")} nextLabel={t("examWorkspace.prepare.path.nextMonth", "下個月")}
            rangeStart={range?.start} rangeEnd={range?.end}
            onChange={(day) => { setOpen(false); onPick(day); }} />
        </div>
      )}
    </div>
  );
}

/** Picks the exam window as a teacher plans it: the start date, the start and end times, and an end date once it crosses days. */
export function ScheduleEditor({ startInput, endInput, invalid, onWindow }: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const saved = readWindow(startInput, endInput);

  const save = (day: string, start: number, end: number) => onWindow(inputAt(day, start), inputAt(day, end));
  const pickDay = (key: string) => {
    if (saved) save(key, saved.start, saved.end);
    else save(key, DEFAULT_START, DEFAULT_START + DEFAULT_LENGTH);
  };
  const moveStart = (start: number) => {
    if (!saved || start < 0 || start >= DAY) return;
    save(saved.day, start, start + saved.end - saved.start);
  };
  const moveEnd = (end: number) => {
    if (saved && end > saved.start) save(saved.day, saved.start, end);
  };

  const shortDate = new Intl.DateTimeFormat(i18n.language, { month: "numeric", day: "numeric", weekday: "short" });
  const endDay = saved ? dayKey(dateOf(saved.day, saved.end)) : "";
  const endOffset = saved ? daysBetween(saved.day, endDay) : 0;
  const crosses = endOffset > 0;
  const endTime = saved ? saved.end - endOffset * DAY : 0;
  const toggleCrossing = () => {
    if (!saved) return;
    if (!crosses) save(saved.day, saved.start, DAY + endTime);
    else save(saved.day, saved.start, endTime > saved.start ? endTime : Math.min(saved.start + 60, DAY - STEP));
  };
  const range = saved && crosses ? { start: saved.day, end: endDay } : null;

  return (
    <div className={styles.schedule}>
      {invalid && <p className={styles.error}>{t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間")}</p>}
      <div className={styles.row}>
        <span className={styles.rowLabel}>{path("rowStart", "開始")}</span>
        <div className={styles.end}>
          <DateField label={path("startDay", "開始日期")} value={saved?.day ?? ""} range={range} onPick={pickDay}
            text={saved ? shortDate.format(dateOf(saved.day)) : path("notSet", "未設定")} />
          {saved && (
            <TimeField label={t("examWorkspace.publish.startAt", "開始時間")} earlier={path("startEarlier", "開始早 5 分鐘")}
              later={path("startLater", "開始晚 5 分鐘")} minutes={saved.start} canEarlier={saved.start - STEP >= 0}
              onTime={moveStart} onStep={(by) => moveStart(saved.start + by)} />
          )}
        </div>
      </div>
      {saved && (
        <div className={styles.row}>
          <span className={styles.rowLabel}>{path("rowEnd", "結束")}</span>
          <div className={styles.end}>
            {crosses && (
              <DateField label={path("endDay", "結束日期")} value={endDay} min={shiftDays(saved.day, 1)} range={range}
                text={shortDate.format(dateOf(endDay))}
                onPick={(key) => moveEnd(daysBetween(saved.day, key) * DAY + endTime)} />
            )}
            <TimeField label={t("examWorkspace.publish.endAt", "結束時間")} earlier={path("endEarlier", "結束早 5 分鐘")}
              later={path("endLater", "結束晚 5 分鐘")} minutes={saved.end} canEarlier={saved.end - STEP > saved.start}
              onTime={(minutes) => moveEnd(endOffset * DAY + minutes)} onStep={(by) => moveEnd(saved.end + by)} />
            <label className={styles.crossing}>
              <input type="checkbox" checked={crosses} onChange={toggleCrossing} />
              {path("crossesDays", "跨日")}
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
