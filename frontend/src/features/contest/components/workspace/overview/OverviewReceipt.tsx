import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Login, Logout, Play, Stop, Timer } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { Numeral } from "@/shared/ui/kit";
import styles from "./StudentExamPage.module.scss";

const DONE = new Set(["photo_confirmed", "teacher_assisted"]);
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };
const MONTH_DAY: Intl.DateTimeFormatOptions = { month: "numeric", day: "numeric" };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "short" };

const ICON: Record<string, ReactNode> = {
  checkIn: <Login size={16} aria-hidden="true" />,
  start: <Play size={16} aria-hidden="true" />,
  handIn: <Stop size={16} aria-hidden="true" />,
  spent: <Timer size={16} aria-hidden="true" />,
  checkOut: <Logout size={16} aria-hidden="true" />,
};

/** When each step of the attempt happened, the day beside the time at the same size, and how long it took; nothing about conduct. */
export function OverviewReceipt({ contest }: { contest: ContestDetail }) {
  const { t, i18n } = useTranslation("contest");
  const time = (value?: string) => (value ? new Date(value).toLocaleTimeString(i18n.language, TIME) : null);
  const spent = (ms: number) => {
    const minutes = Math.max(0, Math.round(ms / 60_000));
    return Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
  };
  const day = (value?: string) =>
    value
      ? { monthDay: new Date(value).toLocaleDateString(i18n.language, MONTH_DAY), weekday: new Date(value).toLocaleDateString(i18n.language, WEEKDAY) }
      : null;
  const attendance = contest.attendanceCheckEnabled && !contest.attendancePatrol ? contest.attendanceStatus : undefined;
  const steps: { key: string; label: string; value: string | null; day?: ReturnType<typeof day> }[] = [
    ...(attendance
      ? [{
          key: "checkIn",
          label: t("studentWorkspace.overview.receipt.checkIn", "簽到"),
          value: DONE.has(attendance.checkInStatus) ? t("studentWorkspace.overview.receipt.done", "已完成") : null,
        }]
      : []),
    { key: "start", label: t("studentWorkspace.overview.receipt.start", "開始作答"), value: time(contest.startedAt), day: day(contest.startedAt) },
    { key: "handIn", label: t("studentWorkspace.overview.receipt.handIn", "交卷"), value: time(contest.leftAt), day: day(contest.leftAt) },
    ...(contest.startedAt && contest.leftAt
      ? [{
          key: "spent",
          label: t("studentWorkspace.overview.receipt.spent", "作答時長"),
          value: spent(Date.parse(contest.leftAt) - Date.parse(contest.startedAt)),
        }]
      : []),
    ...(attendance
      ? [{
          key: "checkOut",
          label: t("studentWorkspace.overview.receipt.checkOut", "簽退"),
          value: DONE.has(attendance.checkOutStatus) ? t("studentWorkspace.overview.receipt.done", "已完成") : null,
        }]
      : []),
  ];
  return (
    <ol className={styles.steps}>
      {steps.map((step) => (
        <li key={step.key}>
          <span className={styles.stepLabel}>
            {ICON[step.key]}
            {step.label}
          </span>
          <span className={styles.stepFigure}>
            <Numeral value={step.value ?? "—"} />
            {step.day && <Numeral value={step.day.monthDay} suffix={step.day.weekday} />}
          </span>
        </li>
      ))}
    </ol>
  );
}
