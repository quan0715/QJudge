import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorFilled, WarningAltFilled } from "@carbon/icons-react";
import { LengthChoices, PRESET_LENGTHS } from "@/shared/ui/ExamLengthChoices";
import { useInterval } from "@/shared/hooks/useInterval";
import { Calendar } from "@/shared/ui/kit";
import { DayLabel, dayParts } from "./DayLabel";
import { FlipText } from "./FlipText";
import styles from "./ScheduleEditor.module.scss";

type ScheduleEditorProps = {
  individual?: boolean;
  /** In the creation drawer, let the teacher pick the first day directly. */
  inlineCalendar?: boolean;
  /** Local date-times as YYYY-MM-DDTHH:mm, or "" while unset. */
  startInput: string;
  endInput: string;
  invalid: boolean;
  /** Each student's time in a flexible window, to check the window leaves room to choose when to start. */
  personalMinutes?: number | null;
  /** The window is still being planned, so a start already past is worth a warning. */
  checkPast?: boolean;
  /** Saves both ends at once, so the window never passes through a broken state. */
  onWindow(start: string, end: string): void;
};

const DAY = 24 * 60;
const STEP = 15;
const DEFAULT_START = 9 * 60;
const DEFAULT_LENGTH = 90;
/** A flexible window opens for a week by default, so students really can choose when to start. */
export const FLEXIBLE_WINDOW_MINUTES = 7 * DAY;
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

/** A time typed or picked from a list, the list opening on the current time; the arrow keys walk the list and Enter picks. */
function TimeCombo({ label, text, selected, options, onPick, parse }: TimeComboProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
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

  useEffect(() => {
    if (active !== null) list.current?.querySelectorAll<HTMLElement>('[role="option"]')[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  const close = () => {
    setTyped(null);
    setActive(null);
    setOpen(false);
  };
  const walk = (step: number) => {
    if (!options.length) return;
    const from = active ?? (nearest ? options.indexOf(nearest) : 0);
    setTyped(null);
    setOpen(true);
    setActive(open && active !== null ? Math.min(options.length - 1, Math.max(0, from + step)) : from);
  };

  const commit = () => {
    if (typed !== null) {
      const minutes = parse(typed);
      if (minutes !== null) onPick(minutes);
    }
    close();
  };

  return (
    <div ref={root} className={styles.combo} data-editing={open || typed !== null || undefined}>
      <input className={styles.timeInput} role="combobox" aria-label={label} aria-expanded={open} aria-controls={id}
        aria-activedescendant={open && active !== null ? `${id}-${active}` : undefined}
        aria-autocomplete="none" inputMode="numeric" value={typed ?? text}
        onClick={() => setOpen(true)} onChange={(event) => { setTyped(event.target.value); setActive(null); setOpen(true); }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            walk(event.key === "ArrowDown" ? 1 : -1);
          }
          if (event.key === "Enter") {
            event.preventDefault();
            if (open && active !== null && options[active]) {
              const option = options[active];
              close();
              onPick(option.minutes);
            } else commit();
          }
          if (event.key === "Escape") close();
        }} />
      <span className={styles.timeFace} aria-hidden="true"><FlipText text={text} /></span>
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} className={styles.options}>
          {options.map((option, index) => (
            <li key={option.minutes} id={`${id}-${index}`} role="option" aria-selected={option.minutes === selected}
              data-near={option === nearest || undefined} data-active={index === active || undefined} className={styles.option}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { close(); onPick(option.minutes); }}>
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
  label: string;
  /** The picked day as YYYY-MM-DD, or "" while unset. */
  value: string;
  min?: string;
  range: { start: string; end: string } | null;
  onPick(day: string): void;
};

/** A date shown as a button that opens a month calendar under it; picking a day, Escape or a click elsewhere closes it. */
function DateField({ label, value, min, range, onPick }: DateFieldProps) {
  const { t, i18n } = useTranslation("contest");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    root.current?.querySelector('[role="dialog"]')?.scrollIntoView?.({ block: "nearest" });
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
        aria-label={[label, ...Object.values(dayParts(dateOf(value), i18n.language))].join(" ")} onClick={() => setOpen(!open)}>
        <DayLabel date={dateOf(value)} locale={i18n.language} flip />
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
export function ScheduleEditor({
  individual, inlineCalendar, startInput, endInput, invalid, personalMinutes, checkPast, onWindow,
}: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const [now, setNow] = useState(Date.now);
  useInterval(() => setNow(Date.now()), checkPast ? 60_000 : null);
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
    else save(key, DEFAULT_START, DEFAULT_START + (individual ? FLEXIBLE_WINDOW_MINUTES : DEFAULT_LENGTH));
  };
  const moveStart = (start: number) => {
    if (saved && start >= 0 && start < DAY) save(saved.day, start, individual && start < saved.end ? saved.end : start + saved.end - saved.start);
  };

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

  // No day yet: the month is open, so the first day is one click; the times and length follow from it.
  if (!saved) {
    const label = individual ? t("individual.opens", "開放時間") : path("startDay", "開始日期");
    return (
      <div className={styles.inlineCalendar} data-drawer={inlineCalendar || undefined}>
        {individual && <div className={styles.caption}>{label}</div>}
        <Calendar label={label} locale={i18n.language} value={null}
          previousLabel={path("previousMonth", "上個月")} nextLabel={path("nextMonth", "下個月")}
          onChange={pickDay} />
      </div>
    );
  }

  // Checked as the teacher fills it in: red cannot be saved as it is, amber is allowed but probably not meant.
  const span = saved.end - saved.start;
  const issues: { tone: "danger" | "warning"; text: string }[] = [];
  if (invalid) {
    issues.push({ tone: "danger", text: individual
      ? t("individual.invalid", "截止時間必須晚於開放時間。")
      : t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間") });
  } else {
    if (checkPast && dateOf(saved.day, saved.start).getTime() < now) {
      issues.push({ tone: "warning", text: individual
        ? t("individual.opensPast", "開放時間已經過了，發布後學生就能立刻開始。")
        : t("examWorkspace.prepare.path.startPast", "開始時間已經過了，請確認日期。") });
    }
    if (individual && personalMinutes && span < personalMinutes) {
      issues.push({ tone: "warning", text: t("individual.windowShorter", "開放期間比每人作答時間還短，學生幾乎沒有選擇開始時間的空間。可以開放幾天，或改用固定時段。") });
    } else if (individual && span < DAY) {
      issues.push({ tone: "warning", text: t("individual.windowUnderDay", "開放期間不到一天。彈性時段通常開放幾天，讓學生自己安排時間。") });
    }
    if (!individual && span > DAY) {
      issues.push({ tone: "warning", text: path("longSitting", "考試長度超過一天，請確認結束時間。") });
    }
  }

  // Both timings read as two named ends, each its day and time: a sitting starts and ends, a flexible window opens and closes entry.
  const startCaption = individual ? t("individual.opens", "開放時間") : t("examWorkspace.publish.startAt", "開始時間");
  const endCaption = individual ? t("individual.latest", "截止時間") : t("examWorkspace.publish.endAt", "結束時間");
  return (
    <div className={styles.schedule} data-drawer={inlineCalendar || undefined}>
      {/* The window as its summary reads, each day and time pressable to change; the one being changed grows. */}
      <div className={styles.line}>
        <div className={styles.endpoint}>
          <span className={styles.caption}>{startCaption}</span>
          <span className={styles.figures}>
            <DateField label={individual ? startCaption : path("startDay", "開始日期")} value={saved.day} range={range} onPick={pickDay} />
            <TimeCombo label={startCaption} text={clock(saved.start)} selected={saved.start}
              options={quarterHours.map((minutes) => ({ minutes, label: clock(minutes) }))}
              parse={parseClock} onPick={moveStart} />
          </span>
        </div>
        <span className={styles.arrow} aria-hidden="true">→</span>
        <div className={styles.endpoint} data-end="">
          <span className={styles.caption}>{endCaption}</span>
          <span className={styles.figures}>
            <DateField label={individual ? endCaption : path("endDay", "結束日期")} value={endDay} min={saved.day} range={range}
              onPick={(key) => {
                const end = daysBetween(saved.day, key) * DAY + endTime;
                pickEnd(end > saved.start ? end : saved.start + 60);
              }} />
            {individual ? (
              <TimeCombo label={endCaption} text={clock(endTime)} selected={endTime}
                options={quarterHours.filter((time) => endOffset > 0 || time > saved.start)
                  .map((minutes) => ({ minutes, label: clock(minutes) }))}
                onPick={(time) => pickEnd(endOffset * DAY + time)}
                parse={(value) => {
                  const time = parseClock(value);
                  return time !== null && endOffset * DAY + time > saved.start ? time : null;
                }} />
            ) : (
              <TimeCombo label={endCaption} text={clock(endTime)} selected={saved.end}
                options={endOptions} onPick={pickEnd}
                parse={(text) => {
                  const time = parseClock(text);
                  const end = time === null ? null : endOffset * DAY + time;
                  return end !== null && end > saved.start ? end : null;
                }} />
            )}
          </span>
        </div>
      </div>
      {issues.length > 0 && (
        <ul className={styles.issues}>
          {issues.map((issue) => (
            <li key={issue.text} data-tone={issue.tone} role={issue.tone === "danger" ? "alert" : undefined}>
              {issue.tone === "danger" ? <ErrorFilled size={16} aria-hidden="true" /> : <WarningAltFilled size={16} aria-hidden="true" />}
              {issue.text}
            </li>
          ))}
        </ul>
      )}
      {!individual && (
        <LengthChoices label={path("length", "考試長度")} value={length} custom={custom} format={duration}
          onPick={(preset) => { setCustom(false); save(saved.day, saved.start, saved.start + preset); }}
          onCustom={() => setCustom(true)} />
      )}
    </div>
  );
}
