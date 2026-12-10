import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Calendar, Select } from "@/shared/ui/kit";
import styles from "./ExamSettings.module.scss";

type Endpoint = "startTime" | "endTime";

type ScheduleEditorProps = {
  /** Local date-times as YYYY-MM-DDTHH:mm, or "" while unset. */
  startInput: string;
  endInput: string;
  invalid: boolean;
  onChange(field: Endpoint, value: string): void;
  onQuick(minutes: number): void;
  /** The exam's length, shown under the two endpoints. */
  duration?: string;
  /** The calendar and clock show only while the schedule is being edited. */
  open: boolean;
  onOpen(): void;
};

const QUICK_DURATIONS = [50, 90, 120] as const;
const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: pad(hour), label: pad(hour) }));
const MINUTES = Array.from({ length: 12 }, (_, step) => ({ value: pad(step * 5), label: pad(step * 5) }));

function split(input: string) {
  const [date, time] = input ? input.split("T") : [];
  const [hour, minute] = time ? time.split(":") : [];
  return { date: date || null, hour: hour || null, minute: minute ? minute.slice(0, 2) : null };
}

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Picks the exam's start and end: one endpoint at a time, a day on the month grid and its hour and minute. */
export function ScheduleEditor({ startInput, endInput, invalid, onChange, onQuick, duration, open, onOpen }: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const [editing, setEditing] = useState<Endpoint>("startTime");
  const start = split(startInput);
  const end = split(endInput);
  const labels: Record<Endpoint, string> = {
    startTime: t("examWorkspace.publish.startAt", "開始時間"),
    endTime: t("examWorkspace.publish.endAt", "結束時間"),
  };
  const notSet = t("examWorkspace.prepare.path.notSet", "未設定");
  const current = editing === "startTime" ? start : end;
  // A new end takes the start's clock, so picking its day alone gives a same-time span to adjust.
  const fallback = editing === "endTime" && start.hour ? start : { date: null, hour: "09", minute: "00" };
  const commit = (next: Partial<ReturnType<typeof split>>) => {
    const date = next.date ?? current.date ?? (editing === "endTime" ? start.date : null) ?? todayKey();
    const hour = next.hour ?? current.hour ?? fallback.hour ?? "09";
    const minute = next.minute ?? current.minute ?? fallback.minute ?? "00";
    onChange(editing, `${date}T${hour}:${minute}`);
  };
  const shown = (endpoint: ReturnType<typeof split>) =>
    endpoint.date ? `${endpoint.date.slice(5).replace("-", "/")} ${endpoint.hour}:${endpoint.minute}` : notSet;
  const minuteOptions = current.minute && !MINUTES.some((option) => option.value === current.minute)
    ? [...MINUTES, { value: current.minute, label: current.minute }].sort((a, b) => a.value.localeCompare(b.value))
    : MINUTES;

  return (
    <div className={styles.schedule}>
      <div className={styles.endpoints}>
        {(["startTime", "endTime"] as const).map((endpoint) => {
          const value = endpoint === "startTime" ? start : end;
          return (
            <button key={endpoint} type="button" data-navigation="" className={styles.endpoint} aria-pressed={open && editing === endpoint}
              aria-invalid={endpoint === "endTime" && invalid ? true : undefined} onClick={() => { setEditing(endpoint); onOpen(); }}>
              <span className={styles.endpointLabel}>{labels[endpoint]}</span>
              <span className={styles.endpointValue} data-off={!value.date || undefined}>{shown(value)}</span>
            </button>
          );
        })}
      </div>
      {invalid && <p className={styles.error}>{t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間")}</p>}
      {duration && !invalid && <span className={styles.duration}>{duration}</span>}
      {open && (
        <>
          <Calendar key={editing} label={labels[editing]} locale={i18n.language} value={current.date}
            previousLabel={t("examWorkspace.prepare.path.previousMonth", "上個月")} nextLabel={t("examWorkspace.prepare.path.nextMonth", "下個月")}
            rangeStart={start.date} rangeEnd={end.date} onChange={(date) => commit({ date })} />
          <div className={styles.time}>
            <Select label={labels[editing] + "：" + t("examWorkspace.prepare.path.hour", "時")} options={HOURS}
              value={current.hour ?? fallback.hour ?? "09"} onChange={(hour) => commit({ hour })} />
            <span className={styles.timeColon} aria-hidden="true">:</span>
            <Select label={labels[editing] + "：" + t("examWorkspace.prepare.path.minute", "分")} options={minuteOptions}
              value={current.minute ?? fallback.minute ?? "00"} onChange={(minute) => commit({ minute })} />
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
