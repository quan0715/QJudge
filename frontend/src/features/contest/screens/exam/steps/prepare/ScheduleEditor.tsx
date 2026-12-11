import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Calendar as CalendarIcon } from "@carbon/icons-react";
import { Calendar } from "@/shared/ui/kit";
import styles from "./ScheduleEditor.module.scss";

type ScheduleEditorProps = {
  individual?: boolean;
  /** Local date-times as YYYY-MM-DDTHH:mm, or "" while unset. */
  startInput: string;
  endInput: string;
  invalid: boolean;
  /** Saves both ends at once, so the window never passes through a broken state. */
  onWindow(start: string, end: string): void;
};

const DAY = 24 * 60;
const STEP = 15;
const PRESET_LENGTHS = [30, 60, 90, 120, 180] as const;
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

type TimeOption = { minutes: number; label: string; hint?: string };

type TimeComboProps = {
  label: string;
  /** The time shown in the field. */
  text: string;
  /** The option the list opens on, or the nearest one to it. */
  selected: number;
  options: TimeOption[];
  onPick(minutes: number): void;
  /** Reads a typed time; null refuses it and the field goes back to what it showed. */
  parse(text: string): number | null;
};

/** A time typed or picked from a list, the list opening on the current time. */
function TimeCombo({ label, text, selected, options, onPick, parse }: TimeComboProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const nearest = options.reduce<TimeOption | null>((best, option) =>
    !best || Math.abs(option.minutes - selected) < Math.abs(best.minutes - selected) ? option : best, null);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("[data-near]")?.scrollIntoView?.({ block: "center" });
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const commit = () => {
    if (typed !== null) {
      const minutes = parse(typed);
      if (minutes !== null) onPick(minutes);
    }
    setTyped(null);
    setOpen(false);
  };

  return (
    <div ref={root} className={styles.combo}>
      <input className={styles.timeInput} role="combobox" aria-label={label} aria-expanded={open} aria-controls={id}
        aria-autocomplete="none" inputMode="numeric" value={typed ?? text}
        onClick={() => setOpen(true)} onChange={(event) => { setTyped(event.target.value); setOpen(true); }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") { setTyped(null); setOpen(false); }
        }} />
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} className={styles.options}>
          {options.map((option) => (
            <li key={option.minutes} role="option" aria-selected={option.minutes === selected}
              data-near={option === nearest || undefined} className={styles.option}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { setTyped(null); setOpen(false); onPick(option.minutes); }}>
              <span>{option.label}</span>
              {option.hint && <span className={styles.optionHint}>{option.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type DateFieldProps = {
  showIcon?: boolean;
  label: string;
  /** The picked day as YYYY-MM-DD, or "" while unset. */
  value: string;
  text: string;
  min?: string;
  range: { start: string; end: string } | null;
  onPick(day: string): void;
};

/** A date shown as a button that opens a month calendar under it; picking a day, Escape or a click elsewhere closes it. */
function DateField({ showIcon, label, value, text, min, range, onPick }: DateFieldProps) {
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
        {showIcon && <CalendarIcon size={16} aria-hidden="true" />}{text}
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

/** Picks the exam window as a teacher plans it: the start date and time from lists, then a length in one click, or a custom end. */
export function ScheduleEditor({ individual, startInput, endInput, invalid, onWindow }: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const saved = readWindow(startInput, endInput);
  const length = saved ? saved.end - saved.start : null;
  const [custom, setCustom] = useState(() => saved !== null && !PRESET_LENGTHS.some((preset) => preset === length));

  const duration = (minutes: number) => {
    const days = Math.floor(minutes / DAY);
    const hours = Math.floor((minutes % DAY) / 60);
    const rest = minutes % 60;
    return [
      days && path("durationDays", "{{count}} 天", { count: days }),
      hours && path("durationHours", "{{count}} 小時", { count: hours }),
      rest && path("durationMinutes", "{{count}} 分", { count: rest }),
    ].filter(Boolean).join(" ");
  };
  const nextDay = path("nextDay", "隔天");

  const save = (day: string, start: number, end: number) => onWindow(inputAt(day, start), inputAt(day, end));
  const pickDay = (key: string) => {
    if (saved) {
      const cutoff = daysBetween(key, saved.day) * DAY + saved.end;
      save(key, saved.start, individual && cutoff > saved.start ? cutoff : saved.end);
    }
    else save(key, DEFAULT_START, DEFAULT_START + DEFAULT_LENGTH);
  };
  const moveStart = (start: number) => {
    if (saved && start >= 0 && start < DAY) save(saved.day, start, individual && start < saved.end ? saved.end : start + saved.end - saved.start);
  };

  const shortDate = new Intl.DateTimeFormat(i18n.language, { month: "numeric", day: "numeric", weekday: "short" });
  const endDay = saved ? dayKey(dateOf(saved.day, saved.end)) : "";
  const endOffset = saved ? daysBetween(saved.day, endDay) : 0;
  const endTime = saved ? saved.end - endOffset * DAY : 0;
  const range = saved && endOffset > 0 ? { start: saved.day, end: endDay } : null;
  const quarterHours = Array.from({ length: DAY / STEP }, (_, index) => index * STEP);
  /** Quarter hours after the start, running on past midnight for a day; a window over several days lists its end day. */
  const endOptions: TimeOption[] = !saved ? [] : saved.end - saved.start <= DAY
    ? quarterHours.map((offset) => (Math.floor(saved.start / STEP) + 1) * STEP + offset).map((minutes) => ({
      minutes,
      label: (minutes >= DAY ? nextDay + " " : "") + clock(minutes % DAY),
      hint: duration(minutes - saved.start),
    }))
    : quarterHours.map((time) => endOffset * DAY + time).map((minutes) => ({ minutes, label: clock(minutes % DAY), hint: duration(minutes - saved.start) }));

  const pickEnd = (end: number) => {
    if (!saved || end <= saved.start) return;
    setCustom(!PRESET_LENGTHS.some((preset) => preset === end - saved.start));
    save(saved.day, saved.start, end);
  };

  if (individual) {
    const opens = t("individual.opens", "開放時間");
    const latest = t("individual.latest", "最晚開始時間");
    const empty = t("individual.pickDate", "選擇日期");
    const date = new Intl.DateTimeFormat(i18n.language, { year: "numeric", month: "2-digit", day: "2-digit" });
    return (
      <div className={styles.window}>
        <div>
          <div className={styles.caption}>{opens}</div>
          <div className={styles.fields}>
            <DateField showIcon label={opens} value={saved?.day ?? ""} range={range} onPick={pickDay}
              text={saved ? date.format(dateOf(saved.day)) : empty} />
            {!saved && <span className={styles.emptyTime} aria-hidden="true">--:--</span>}
            {saved && <TimeCombo label={opens} text={clock(saved.start)} selected={saved.start}
              options={quarterHours.map((minutes) => ({ minutes, label: clock(minutes) }))}
              parse={parseClock} onPick={moveStart} />}
          </div>
        </div>
        <div>
          <div className={styles.caption}>{latest}</div>
          <div className={styles.fields}>
            <DateField showIcon label={latest} value={endDay} min={saved?.day} range={range}
              text={saved ? date.format(dateOf(endDay)) : empty}
              onPick={(key) => {
                if (!saved) return pickDay(key);
                const end = daysBetween(saved.day, key) * DAY + endTime;
                pickEnd(end > saved.start ? end : saved.start + 60);
              }} />
            {!saved && <span className={styles.emptyTime} aria-hidden="true">--:--</span>}
            {saved && <TimeCombo label={latest} text={clock(endTime)} selected={endTime}
              options={quarterHours.filter((time) => endOffset > 0 || time > saved.start)
                .map((minutes) => ({ minutes, label: clock(minutes) }))}
              onPick={(time) => pickEnd(endOffset * DAY + time)}
              parse={(value) => {
                const time = parseClock(value);
                return time !== null && endOffset * DAY + time > saved.start ? time : null;
              }} />}
          </div>
        </div>
        {invalid && <p className={styles.error}>{t("individual.invalid", "最晚開始時間必須晚於開放時間。")}</p>}
      </div>
    );
  }

  return (
    <div className={styles.schedule}>
      {invalid && <p className={styles.error}>{t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間")}</p>}
      {/* The window as the folded block shows it, each part of it clickable to change. */}
      <div className={styles.line}>
        <DateField label={path("startDay", "開始日期")} value={saved?.day ?? ""} range={range} onPick={pickDay}
          text={saved ? shortDate.format(dateOf(saved.day)) : path("notSet", "未設定")} />
        {saved && (
          <>
            <TimeCombo label={t("examWorkspace.publish.startAt", "開始時間")} text={clock(saved.start)} selected={saved.start}
              options={quarterHours.map((minutes) => ({ minutes, label: clock(minutes) }))}
              parse={parseClock} onPick={moveStart} />
            <span className={styles.arrow} aria-hidden="true">→</span>
            {custom ? (
              <DateField label={path("endDay", "結束日期")} value={endDay} min={saved.day} range={range}
                text={shortDate.format(dateOf(endDay))}
                onPick={(key) => {
                  const end = daysBetween(saved.day, key) * DAY + endTime;
                  pickEnd(end > saved.start ? end : saved.start + 60);
                }} />
            ) : endOffset > 0 && <span className={styles.lineDay}>{nextDay}</span>}
            <TimeCombo label={t("examWorkspace.publish.endAt", "結束時間")} text={clock(endTime)} selected={saved.end}
              options={endOptions} onPick={pickEnd}
              parse={(text) => {
                const time = parseClock(text);
                const end = time === null ? null : endOffset * DAY + time;
                return end !== null && end > saved.start ? end : null;
              }} />
          </>
        )}
      </div>
      {saved && (
        <div role="group" aria-label={path("length", "考試長度")} className={styles.lengths}>
          {PRESET_LENGTHS.map((preset) => (
            <button key={preset} type="button" className={styles.choice} aria-pressed={!custom && length === preset}
              onClick={() => { setCustom(false); save(saved.day, saved.start, saved.start + preset); }}>
              {duration(preset)}
            </button>
          ))}
          <button type="button" className={styles.choice} aria-pressed={custom} onClick={() => setCustom(true)}>{path("custom", "自訂")}</button>
        </div>
      )}
    </div>
  );
}
