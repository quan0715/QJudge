import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import styles from "./ScheduleEditor.module.scss";

type Endpoint = "startTime" | "endTime";

type ScheduleEditorProps = {
  /** Local date-times as YYYY-MM-DDTHH:mm, or "" while unset. */
  startInput: string;
  endInput: string;
  invalid: boolean;
  /** The exam's length, read under the span. */
  duration?: string;
  /** The day strip and the timeline show only while the schedule is being edited. */
  open: boolean;
  onOpen(): void;
  /** Moves one end of the window. */
  onChange(field: Endpoint, value: string): void;
  /** Sets both ends at once, so the window moves as a whole. */
  onWindow(start: string, end: string): void;
  onQuick(minutes: number): void;
};

const QUICK_DURATIONS = [50, 90, 120] as const;
const DAY = 24 * 60;
const STEP = 5;
/** Height of one hour on the timeline. */
const HOUR_PX = 32;
const DEFAULT_START = 9 * 60;
const DEFAULT_LENGTH = 90;
const pad = (value: number) => String(value).padStart(2, "0");

type Day = { year: number; month: number; day: number };

const parseDay = (key: string): Day => {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
};
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateOf = (key: string, minutes = 0) => {
  const { year, month, day } = parseDay(key);
  return new Date(year, month - 1, day, 0, minutes);
};
/** A day plus minutes from its midnight, as a local input value; minutes past midnight roll into the next day. */
const inputAt = (key: string, minutes: number) => {
  const date = dateOf(key, minutes);
  return `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;

/** The window as the start's day and both ends in minutes from that day's midnight. */
function readWindow(startInput: string, endInput: string) {
  if (!startInput) return null;
  const [day, time] = startInput.split("T");
  const [hour, minute] = (time ?? "").split(":").map(Number);
  const start = hour * 60 + minute;
  if (!endInput) return { day, start, end: start + DEFAULT_LENGTH };
  const end = Math.round((dateOf(endInput.split("T")[0]).getTime() - dateOf(day).getTime()) / 60_000)
    + Number(endInput.slice(11, 13)) * 60 + Number(endInput.slice(14, 16));
  return { day, start, end };
}

const weekOf = (key: string) => {
  const date = dateOf(key);
  date.setDate(date.getDate() - date.getDay());
  return dayKey(date);
};
const shiftDays = (key: string, days: number) => {
  const date = dateOf(key);
  date.setDate(date.getDate() + days);
  return dayKey(date);
};

/** Picks the exam window: a week of days to put it on, and a block on the day's timeline whose ends stretch. */
export function ScheduleEditor({ startInput, endInput, invalid, duration, open, onOpen, onChange, onWindow, onQuick }: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const saved = readWindow(startInput, endInput);
  const [week, setWeek] = useState(() => weekOf(saved?.day ?? dayKey(new Date())));
  // While a pointer drags the block, it moves here first and is saved on release.
  const [drag, setDrag] = useState<{ start: number; end: number } | null>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const shown = saved && drag ? { ...saved, ...drag } : saved;
  const notSet = t("examWorkspace.prepare.path.notSet", "未設定");
  const labels: Record<Endpoint, string> = {
    startTime: t("examWorkspace.publish.startAt", "開始時間"),
    endTime: t("examWorkspace.publish.endAt", "結束時間"),
  };

  // Opening scrolls the timeline to the window.
  const startMinute = saved?.start;
  useEffect(() => {
    if (!open || !timeline.current) return;
    timeline.current.scrollTop = Math.max(0, ((startMinute ?? DEFAULT_START) - 60) * HOUR_PX / 60);
  }, [open, startMinute]);

  const pickDay = (key: string) => {
    if (saved) onWindow(inputAt(key, saved.start), inputAt(key, saved.end));
    else onWindow(inputAt(key, DEFAULT_START), inputAt(key, DEFAULT_START + DEFAULT_LENGTH));
  };
  const limits = (endpoint: Endpoint, window: { start: number; end: number }) =>
    endpoint === "startTime" ? { min: 0, max: window.end - STEP } : { min: window.start + STEP, max: Math.max(DAY, window.end) };
  const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value));
  const snap = (value: number) => Math.round(value / STEP) * STEP;

  const nudge = (endpoint: Endpoint) => (event: KeyboardEvent) => {
    if (!saved) return;
    const by = { ArrowUp: -STEP, ArrowLeft: -STEP, ArrowDown: STEP, ArrowRight: STEP, PageUp: -60, PageDown: 60 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const current = endpoint === "startTime" ? saved.start : saved.end;
    const next = clamp(current + by, limits(endpoint, saved));
    if (next !== current) onChange(endpoint, inputAt(saved.day, next));
  };

  // Dragging an end stretches the block; dragging its body moves it whole.
  const grab = (part: Endpoint | "body") => (event: PointerEvent<HTMLElement>) => {
    if (!saved) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    const from = event.clientY;
    const origin = { start: saved.start, end: saved.end };
    let latest = origin;
    const move = (moveEvent: globalThis.PointerEvent) => {
      const delta = snap((moveEvent.clientY - from) * 60 / HOUR_PX);
      if (part === "body") {
        const length = origin.end - origin.start;
        const start = clamp(origin.start + delta, { min: 0, max: DAY - length });
        latest = { start, end: start + length };
      } else if (part === "startTime") {
        latest = { ...origin, start: clamp(origin.start + delta, limits("startTime", origin)) };
      } else {
        latest = { ...origin, end: clamp(origin.end + delta, limits("endTime", origin)) };
      }
      setDrag(latest);
    };
    const release = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", release);
      target.removeEventListener("pointercancel", release);
      setDrag(null);
      if (latest.start === origin.start && latest.end === origin.end) return;
      if (part === "startTime") onChange("startTime", inputAt(saved.day, latest.start));
      else if (part === "endTime") onChange("endTime", inputAt(saved.day, latest.end));
      else onWindow(inputAt(saved.day, latest.start), inputAt(saved.day, latest.end));
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", release);
    target.addEventListener("pointercancel", release);
  };

  const fullDate = new Intl.DateTimeFormat(i18n.language, { dateStyle: "full" });
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "narrow" });
  const monthTitle = new Intl.DateTimeFormat(i18n.language, { year: "numeric", month: "long" });
  const shortDate = new Intl.DateTimeFormat(i18n.language, { month: "numeric", day: "numeric", weekday: "short" });
  const days = Array.from({ length: 7 }, (_, index) => shiftDays(week, index));
  const today = dayKey(new Date());
  const endDay = shown && shown.end > DAY ? dayKey(dateOf(shown.day, shown.end)) : null;

  return (
    <div className={styles.schedule}>
      <button type="button" data-navigation="" className={styles.summary} aria-expanded={open} onClick={onOpen}>
        <span className={styles.span} data-tone={!shown ? "unset" : invalid ? "danger" : undefined}>
          {shown ? (
            <>
              {clock(shown.start)}
              <ChevronRight size={20} aria-label="→" className={styles.arrow} />
              {clock(shown.end)}
            </>
          ) : notSet}
        </span>
        {shown && (
          <span className={styles.meta}>
            {shortDate.format(dateOf(shown.day))}
            {endDay ? " – " + shortDate.format(dateOf(endDay)) : ""}
            {duration && !invalid ? " · " + duration : ""}
          </span>
        )}
      </button>
      {invalid && <p className={styles.error}>{t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間")}</p>}

      {open && (
        <>
          <div className={styles.strip}>
            <div className={styles.stripHead}>
              <span className={styles.month}>{monthTitle.format(dateOf(days[3]))}</span>
              <button type="button" data-navigation="" className={styles.page} aria-label={t("examWorkspace.prepare.path.previousWeek", "上一週")}
                onClick={() => setWeek(shiftDays(week, -7))}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button type="button" data-navigation="" className={styles.page} aria-label={t("examWorkspace.prepare.path.nextWeek", "下一週")}
                onClick={() => setWeek(shiftDays(week, 7))}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <div role="group" aria-label={t("examWorkspace.prepare.path.day", "日期")} className={styles.days}>
              {days.map((key) => (
                <button key={key} type="button" className={styles.day} aria-pressed={shown?.day === key}
                  aria-label={fullDate.format(dateOf(key))} data-today={key === today || undefined} onClick={() => pickDay(key)}>
                  <span className={styles.weekday} aria-hidden="true">{weekday.format(dateOf(key))}</span>
                  <span className={styles.date} aria-hidden="true">{parseDay(key).day}</span>
                </button>
              ))}
            </div>
          </div>

          <div ref={timeline} className={styles.timeline}>
            <div className={styles.hours} style={{ height: 24 * HOUR_PX }}>
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} className={styles.hour} style={{ top: hour * HOUR_PX }}>{pad(hour)}:00</span>
              ))}
              {shown && (
                <div className={styles.block} data-dragging={drag ? true : undefined}
                  style={{ top: shown.start * HOUR_PX / 60, height: (Math.min(shown.end, DAY) - shown.start) * HOUR_PX / 60 }}
                  onPointerDown={grab("body")}>
                  {(["startTime", "endTime"] as const).map((endpoint) => {
                    const value = endpoint === "startTime" ? shown.start : shown.end;
                    const range = limits(endpoint, shown);
                    return (
                      <span key={endpoint} role="slider" tabIndex={0} className={styles.handle} data-end={endpoint}
                        aria-label={labels[endpoint]} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={value}
                        aria-valuetext={clock(value)} onKeyDown={nudge(endpoint)} onPointerDown={grab(endpoint)}>
                        <span className={styles.handleTime}>{clock(value)}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className={styles.quick}>
            {QUICK_DURATIONS.map((value) => (
              <Button key={value} size="sm" onClick={() => onQuick(value)}>
                {t("examWorkspace.publish.quickDuration", "{{minutes}} 分鐘", { minutes: value })}
              </Button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
