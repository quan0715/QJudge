function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function fromLocalDateTimeInput(value: string): string | null {
  const match = LOCAL_DATETIME_RE.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
    0,
  );
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function computeExamDurationMinutes(
  startIso?: string | null,
  endIso?: string | null,
): number | null {
  if (!startIso || !endIso) return null;
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return Math.round((endMs - startMs) / 60_000);
}

const DAY_MINUTES = 1440;

export type ExamDurationBreakdown =
  | { kind: "minutes"; minutes: number }
  | { kind: "hours"; hours: number }
  | { kind: "hoursMinutes"; hours: number; minutes: number }
  | { kind: "days"; days: number }
  | { kind: "daysHours"; days: number; hours: number };

export function getExamDurationBreakdown(totalMinutes: number): ExamDurationBreakdown {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) {
    return { kind: "minutes", minutes: safe };
  }
  if (safe < DAY_MINUTES) {
    const hours = Math.floor(safe / 60);
    const remMinutes = safe % 60;
    return remMinutes === 0
      ? { kind: "hours", hours }
      : { kind: "hoursMinutes", hours, minutes: remMinutes };
  }
  if (safe >= 7 * DAY_MINUTES) {
    return { kind: "days", days: Math.round(safe / DAY_MINUTES) };
  }
  const wholeDays = Math.floor(safe / DAY_MINUTES);
  const remHours = Math.round((safe % DAY_MINUTES) / 60);
  if (remHours === 0) {
    return { kind: "days", days: wholeDays };
  }
  if (remHours === 24) {
    return { kind: "days", days: wholeDays + 1 };
  }
  return { kind: "daysHours", days: wholeDays, hours: remHours };
}

export function formatExamDuration(
  totalMinutes: number,
  t: (key: string, defaultValue: string, options?: Record<string, number>) => string,
): string {
  const b = getExamDurationBreakdown(totalMinutes);
  switch (b.kind) {
    case "minutes":
      return t("examWorkspace.publish.duration.minutes", "{{minutes}} 分鐘", {
        minutes: b.minutes,
      });
    case "hours":
      return t("examWorkspace.publish.duration.hours", "{{hours}} 小時", {
        hours: b.hours,
      });
    case "hoursMinutes":
      return t("examWorkspace.publish.duration.hoursMinutes", "{{hours}} 小時 {{minutes}} 分鐘", {
        hours: b.hours,
        minutes: b.minutes,
      });
    case "days":
      return t("examWorkspace.publish.duration.days", "{{days}} 天", {
        days: b.days,
      });
    case "daysHours":
      return t("examWorkspace.publish.duration.daysHours", "{{days}} 天 {{hours}} 小時", {
        days: b.days,
        hours: b.hours,
      });
  }
}
