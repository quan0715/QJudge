export const DAY = 24 * 60;
export const STEP = 15;
const pad = (value: number) => String(value).padStart(2, "0");

export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const dateOf = (key: string, minutes = 0) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 0, minutes);
};
/** A day plus minutes from its midnight, as a local input value; minutes past midnight roll into later days. */
export const inputAt = (key: string, minutes: number) => {
  const date = dateOf(key, minutes);
  return `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
export const clock = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
export const daysBetween = (from: string, to: string) => Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000);

/** Reads a typed time such as 8:05, 08:05 or 0805 as minutes from midnight. */
export function parseClock(text: string): number | null {
  const match = text.trim().match(/^(\d{1,2}):(\d{1,2})$/) ?? text.trim().match(/^(\d{2})(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** The window as the start's day and both ends in minutes from that day's midnight. */
export function readWindow(startInput: string, endInput: string, defaultLength: number) {
  if (!startInput) return null;
  const [day, time] = startInput.split("T");
  const start = parseClock(time ?? "") ?? 0;
  if (!endInput) return { day, start, end: start + defaultLength };
  const [endDay, endTime] = endInput.split("T");
  return { day, start, end: daysBetween(day, endDay) * DAY + (parseClock(endTime ?? "") ?? 0) };
}

/** A day as its month and day figures, and its weekday as a word. */
export function dayParts(date: Date, locale: string) {
  return {
    day: new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(date),
    weekday: new Intl.DateTimeFormat(locale, { weekday: "short" }).format(date),
  };
}

/** A time of day on the 24-hour clock, as the window's figures show it. */
export const clockOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** A moment in a sentence, written as the figures write it: 12/11 週五 00:17. */
export function momentText(iso: string, locale: string) {
  const date = new Date(iso);
  const { day, weekday } = dayParts(date, locale);
  return `${day} ${weekday} ${clockOf(date)}`;
}
