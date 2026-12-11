import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "@carbon/icons-react";
import styles from "./Calendar.module.scss";

type CalendarProps = {
  /** Names the month grid for assistive tech. */
  label: string;
  locale: string;
  previousLabel: string;
  nextLabel: string;
  /** The picked day as YYYY-MM-DD, or null when none is. */
  value: string | null;
  onChange(date: string): void;
  /** Days from rangeStart to rangeEnd (YYYY-MM-DD) are shaded, such as an exam that runs past midnight. */
  rangeStart?: string | null;
  rangeEnd?: string | null;
  /** The earliest day that can be picked (YYYY-MM-DD); days before it are disabled. */
  min?: string | null;
};

const pad = (value: number) => String(value).padStart(2, "0");
const toKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromKey = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** A month of days to pick one from, in the kit's grid: arrows walk the days, the chevrons the months. */
export function Calendar({ label, locale, previousLabel, nextLabel, value, onChange, rangeStart, rangeEnd, min }: CalendarProps) {
  const initial = value ? fromKey(value) : new Date();
  const [month, setMonth] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const [active, setActive] = useState(() => toKey(value ? initial : new Date()));
  const grid = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${active}"]`)?.focus();
  }, [active, month]);

  const first = month.getDay();
  const days = Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, index) =>
    new Date(month.getFullYear(), month.getMonth(), index + 1));
  const weeks: (Date | null)[][] = [];
  const cells: (Date | null)[] = [...Array(first).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));

  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const title = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(month);
  const monthHasActive = active.startsWith(`${month.getFullYear()}-${pad(month.getMonth() + 1)}-`);
  const tabbable = monthHasActive ? active : toKey(month);
  const today = toKey(new Date());

  const shiftMonth = (offset: number) => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  const walk = (event: KeyboardEvent<HTMLButtonElement>, from: Date) => {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    const next = addDays(from, step);
    pendingFocus.current = true;
    setActive(toKey(next));
    if (next.getMonth() !== month.getMonth() || next.getFullYear() !== month.getFullYear()) {
      setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.head}>
        <button type="button" className={styles.nav} aria-label={previousLabel} onClick={() => shiftMonth(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className={styles.title} aria-live="polite">{title}</span>
        <button type="button" className={styles.nav} aria-label={nextLabel} onClick={() => shiftMonth(1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <div ref={grid} role="grid" aria-label={label} className={styles.grid}>
        <div role="row" className={styles.row}>
          {weeks[0].map((_, index) => (
            <span key={index} role="columnheader" className={styles.weekday}>
              {weekday.format(new Date(2026, 1, 1 + index))}
            </span>
          ))}
        </div>
        {weeks.map((week, row) => (
          <div key={row} role="row" className={styles.row}>
            {week.map((day, index) => {
              if (!day) return <span key={index} role="gridcell" className={styles.blank} />;
              const key = toKey(day);
              const inRange = !!rangeStart && !!rangeEnd && key >= rangeStart && key <= rangeEnd;
              return (
                <span key={key} role="gridcell">
                  <button type="button" data-date={key} className={styles.day} aria-label={fullDate.format(day)}
                    aria-pressed={key === value} disabled={!!min && key < min} tabIndex={key === tabbable ? 0 : -1}
                    data-in-range={inRange || undefined} data-today={key === today || undefined}
                    onKeyDown={(event) => walk(event, day)}
                    onClick={() => { setActive(key); onChange(key); }}>
                    {day.getDate()}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
