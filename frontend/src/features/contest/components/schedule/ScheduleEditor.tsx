import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorFilled, WarningAltFilled } from "@popcornt/ui";
import { isPresetLength } from "./examLengths";
import { LengthChoices } from "./ExamLengthChoices";
import { useExamDuration } from "./useExamDuration";
import { useNowMs } from "@/features/contest/hooks/useNowMs";
import { DateTimeRangePicker } from "@/shared/ui/kit";
import { DAY, dateOf, inputAt, readWindow } from "@/shared/ui/kit/dateTime/localTime";
import styles from "./ScheduleEditor.module.scss";

type ScheduleEditorProps = {
  individual?: boolean;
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
  /** Keep confirmation unavailable until the time field has resolved a blur. */
  onTimePendingChange?(pending: boolean): void;
};

const DEFAULT_LENGTH = 90;
/** A flexible window opens for a week by default, so students really can choose when to start. */
export const FLEXIBLE_WINDOW_MINUTES = 7 * DAY;

/** Picks the exam window as a teacher plans it: the start date and time from lists, then a length in one click, or a custom end. */
export function ScheduleEditor({
  individual, startInput, endInput, invalid, personalMinutes, checkPast, onWindow, onTimePendingChange,
}: ScheduleEditorProps) {
  const { t, i18n } = useTranslation("contest");
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  const now = useNowMs(checkPast ? 60_000 : null);
  const saved = readWindow(startInput, endInput, DEFAULT_LENGTH);
  const length = saved ? saved.end - saved.start : null;
  const [custom, setCustom] = useState(() => saved !== null && !isPresetLength(length));

  const duration = useExamDuration();
  const pending = useRef<{ preset?: number } | null>(null);
  const applyPreset = (start: string, minutes: number) => {
    const window = readWindow(start, "", minutes);
    if (window) onWindow(start, inputAt(window.day, window.end));
  };

  const changeWindow = (start: string, end: string) => {
    if (pending.current?.preset) {
      const { preset } = pending.current;
      delete pending.current.preset;
      applyPreset(start, preset);
      return;
    }
    const next = readWindow(start, end, DEFAULT_LENGTH);
    if (next && start === startInput) setCustom(!isPresetLength(next.end - next.start));
    onWindow(start, end);
  };
  const startCaption = individual ? t("individual.opens", "開放時間") : t("examWorkspace.publish.startAt", "開始時間");
  const endCaption = individual ? t("individual.latest", "截止時間") : t("examWorkspace.publish.endAt", "結束時間");
  const picker = (
    <DateTimeRangePicker start={startInput} end={endInput} onChange={changeWindow}
      onBlur={(event) => {
        if (!(event.target instanceof HTMLInputElement)) return;
        // The shared picker commits on the next frame, after checking whether
        // focus moved into the time menu. This bubbles after its blur handler.
        const edit: { preset?: number } = {};
        pending.current = edit;
        onTimePendingChange?.(true);
        requestAnimationFrame(() => {
          if (pending.current !== edit) return;
          pending.current = null;
          // A rejected or unchanged time emits no change. Use the saved start.
          if (edit.preset) applyPreset(startInput, edit.preset);
          onTimePendingChange?.(false);
        });
      }}
      unsetLabel={path("notSet", "未設定")}
      locale={i18n.language} previousLabel={path("previousMonth", "上個月")} nextLabel={path("nextMonth", "下個月")}
      startLabel={startCaption} endLabel={endCaption} nextDayLabel={path("nextDay", "隔天")}
      startDateLabel={individual ? startCaption : path("startDay", "開始日期")}
      endDateLabel={individual ? endCaption : path("endDay", "結束日期")}
      defaultDuration={individual ? FLEXIBLE_WINDOW_MINUTES : DEFAULT_LENGTH}
      preserve={individual ? "end" : "duration"} formatDuration={individual ? undefined : duration} />
  );
  if (!saved) return picker;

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

  return (
    <div className={styles.schedule}>
      {picker}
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
        <LengthChoices label={path("length", "考試長度")} value={length} custom={custom}
          onPick={(preset) => {
            setCustom(false);
            if (pending.current) pending.current.preset = preset;
            else applyPreset(startInput, preset);
          }}
          onCustom={() => setCustom(true)} />
      )}
    </div>
  );
}
