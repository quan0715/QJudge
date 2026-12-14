import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { Calendar } from "@popcornt/ui";
import { DayLabel } from "./DayLabel";
import { FlipText } from "./FlipText";
import { DAY, STEP, clock, dateOf, dayParts, inputAt, parseClock } from "./localTime";
import styles from "./DateTime.module.scss";

export type TimeOption = { minutes: number; label: string; hint?: string };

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
  const showList = open && options.length > 0;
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
      <input className={styles.timeInput} role="combobox" aria-label={label} aria-expanded={showList} aria-controls={showList ? id : undefined}
        aria-activedescendant={showList && active !== null && options[active] ? `${id}-${active}` : undefined}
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
      {showList && (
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
  /** The picked day as YYYY-MM-DD. */
  value: string;
  min?: string;
  locale: string;
  previousLabel: string;
  nextLabel: string;
  range?: { start: string; end: string } | null;
  onPick(day: string): void;
};

/** A date shown as a button that opens a month calendar under it; picking a day, Escape or a click elsewhere closes it. */
function DateField({ label, value, min, range, onPick, locale, previousLabel, nextLabel }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    root.current?.querySelector('[role="dialog"]')?.scrollIntoView?.({ block: "nearest" });
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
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
      <button ref={trigger} type="button" className={styles.dateButton} aria-haspopup="dialog" aria-expanded={open}
        aria-label={[label, ...Object.values(dayParts(dateOf(value), locale))].join(" ")} onClick={() => setOpen(!open)}>
        <DayLabel date={dateOf(value)} locale={locale} flip />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={styles.popover}>
          <Calendar label={label} locale={locale} value={value || null} min={min}
            previousLabel={previousLabel} nextLabel={nextLabel}
            rangeStart={range?.start} rangeEnd={range?.end}
            onChange={(day) => { setOpen(false); trigger.current?.focus(); onPick(day); }} />
        </div>
      )}
    </div>
  );
}

export type CalendarLabels = {
  locale: string;
  previousLabel: string;
  nextLabel: string;
};

export type DateTimePickerProps = CalendarLabels & Omit<ComponentPropsWithoutRef<"div">, "onChange"> & {
  /** Local YYYY-MM-DDTHH:mm. An empty string opens the calendar for the first choice. */
  value: string;
  label: string;
  dateLabel?: string;
  defaultMinutes?: number;
  onChange(value: string): void;
  /** Optional constraints for a range endpoint. Offsets are relative to the displayed day. */
  minDay?: string;
  range?: { start: string; end: string } | null;
  options?: TimeOption[];
};

const quarters = Array.from({ length: DAY / STEP }, (_, index) => ({
  minutes: index * STEP, label: clock(index * STEP),
}));

/** A single local date and time. A range supplies its own row and contextual time choices. */
export function DateTimePicker({
  value, label, dateLabel = label, locale, previousLabel, nextLabel, defaultMinutes = 540,
  minDay, range, options = quarters, onChange, className, ...attrs
}: DateTimePickerProps) {
  const [day, time] = value.split("T");
  const minutes = parseClock(time ?? "") ?? defaultMinutes;
  const calendar = { locale, previousLabel, nextLabel, label: dateLabel, min: minDay };
  const pickDay = (key: string) => onChange(inputAt(key, minutes));
  if (!day) {
    return (
      <div className={[styles.initial, className].filter(Boolean).join(" ")} {...attrs}>
        {label === dateLabel && <div className={styles.caption}>{label}</div>}
        <Calendar {...calendar} value={null} onChange={pickDay} />
      </div>
    );
  }
  return (
    <div className={[styles.container, className].filter(Boolean).join(" ")} {...attrs}>
      <div className={styles.line}>
        <div className={styles.endpoint}>
          <span className={styles.caption}>{label}</span>
          <span className={styles.figures}>
            <DateField {...calendar} value={day} range={range} onPick={pickDay} />
            <TimeCombo label={label} text={clock(minutes)} selected={minutes} options={options}
              parse={parseClock} onPick={(next) => onChange(inputAt(day, next))} />
          </span>
        </div>
      </div>
    </div>
  );
}
