import type { ContestDetail } from "@/core/entities/contest.entity";
import { candidateEnd } from "./individualTiming";

const DATE: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", weekday: "short" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

/** An individual exam's availability window is not the student's answering time. */
export function formatEntryTime(
  contest: Pick<ContestDetail, "individualDurationMinutes" | "startTime" | "endTime">,
  language: string,
  minuteUnit: string,
) {
  if (contest.individualDurationMinutes) return `${contest.individualDurationMinutes} ${minuteUnit}`;
  if (!contest.startTime || !contest.endTime) return "";
  const start = new Date(contest.startTime);
  const end = new Date(contest.endTime);
  if (!(end > start)) return "";
  const sameDay = start.toDateString() === end.toDateString();
  const clock = new Intl.DateTimeFormat(language, sameDay ? TIME : { month: "numeric", day: "numeric", ...TIME });
  return `${clock.format(start)}–${clock.format(end)}`;
}

/** The overview and precheck describe exam requirements, even before a session exists. */
export function examOverview(contest: ContestDetail, language: string) {
  const minutes = contest.individualDurationMinutes;
  const waiting = !!minutes && !contest.startedAt && !contest.deadlineAt;
  const start = new Date((minutes && contest.startedAt) || contest.startTime);
  const end = new Date(candidateEnd(contest));
  const valid = !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime());
  const sameDay = start.toDateString() === end.toDateString();
  const dateFormat: Intl.DateTimeFormatOptions = waiting && !sameDay ? { month: "numeric", day: "numeric" } : DATE;
  const stamp = (date: Date) => date.toLocaleString(language, { ...dateFormat, ...TIME });
  const finish = sameDay ? end.toLocaleTimeString(language, TIME) : stamp(end);
  const duration = minutes ? minutes * 60000 : end.getTime() - start.getTime();
  const coding = contest.contestType === "coding";
  return {
    minutes, waiting, end, valid, sameDay, finish, duration, coding,
    opening: valid ? stamp(start) : "",
    monitored: contest.cheatDetectionEnabled ?? contest.isExamMonitored,
    fullscreen: contest.cheatDetectionEnabled ?? contest.requiresFullscreen,
  };
}

export function formatDuration(ms: number, t: (key: string, fallback: string) => string) {
  const minutes = Math.round(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = hours > 0 ? hours + " " + t("studentWorkspace.overview.info.hours", "小時") : "";
  const m = rest > 0 ? rest + " " + t("studentWorkspace.overview.info.minutes", "分鐘") : "";
  return [h, m].filter(Boolean).join(" ") || "0 " + t("studentWorkspace.overview.info.minutes", "分鐘");
}
