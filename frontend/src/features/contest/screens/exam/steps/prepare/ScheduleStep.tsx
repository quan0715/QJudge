import { useId } from "react";
import { useTranslation } from "react-i18next";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { Button, StatusIndicator, TextInput } from "@/shared/ui/kit";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { formatTicketEndpoint, type startCountdown } from "./prepareModel";
import { StepRow, StepToggle } from "./PrepareSteps";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareSteps.module.scss";

const QUICK_DURATIONS = [50, 90, 120] as const;

type ScheduleStepProps = {
  settings: PrepareSettings;
  current: boolean;
  done: boolean;
  countdown: ReturnType<typeof startCountdown>;
  /** A draft whose window has already closed: still publishable, but marked. */
  endsInPast?: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
};

/** Step two: the exam's window in big figures, edited in place. */
export function ScheduleStep({ settings, current, done, countdown, endsInPast = false, open, onOpenChange }: ScheduleStepProps) {
  const { t, i18n } = useTranslation("contest");
  const formId = useId();
  const draft = settings.draft;
  if (!draft) return null;
  const start = formatTicketEndpoint(draft.startTime, i18n.language);
  const end = formatTicketEndpoint(draft.endTime, i18n.language);
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const invalid = minutes !== null && minutes <= 0;
  const date = (endpoint: NonNullable<typeof start>) => endpoint.date.slice(5) + (endpoint.weekday ? "（" + endpoint.weekday + "）" : "");

  return (
    <StepRow index={2} title={t("examWorkspace.prepare.path.schedule", "時段")} done={done} current={current}
      aside={<StepToggle onClick={() => onOpenChange(!open)}>{open ? t("examWorkspace.prepare.done", "完成") : t("examWorkspace.prepare.path.edit", "修改")}</StepToggle>}>
      {start && end ? (
        <div className={styles.window}>
          <p className={styles.windowFigures} data-tone={invalid ? "danger" : endsInPast ? "warning" : undefined}>
            <span>{start.time}</span>
            <span className={styles.arrow} aria-hidden="true">→</span>
            <span>{end.time}</span>
            {endsInPast && !invalid && (
              <StatusIndicator {...CHECK_STATUS.warning} iconOnly>{t("examWorkspace.prepare.path.endsInPast", "結束時間已過")}</StatusIndicator>
            )}
          </p>
          <span className={styles.meta}>
            {date(start)}{start.date !== end.date ? " – " + date(end) : ""}
            {minutes !== null && minutes > 0 ? " · " + formatExamDuration(minutes, t) : ""}
          </span>
          {countdown && (
            <span className={styles.countdown}>
              <span className={styles.meta}>{t("examWorkspace.prepare.path.countdown", "距開考")}</span>
              <span className={styles.countdownFigure}>
                {countdown.days > 0
                  ? t("examWorkspace.prepare.path.countdownDays", "{{days}} 天 {{hours}} 時", countdown)
                  : t("examWorkspace.prepare.path.countdownHours", "{{hours}} 時 {{minutes}} 分", countdown)}
              </span>
            </span>
          )}
        </div>
      ) : (
        <p className={styles.unset}>{t("examWorkspace.prepare.path.scheduleUnset", "尚未設定")}</p>
      )}
      {open && (
        <div id={formId} className={styles.editor}>
          <div className={styles.fieldRow}>
            <TextInput type="datetime-local" label={t("examWorkspace.publish.startAt", "開始時間")} value={settings.startInput}
              onChange={(event) => settings.changeSchedule("startTime", event.target.value)} />
            <TextInput type="datetime-local" label={t("examWorkspace.publish.endAt", "結束時間")} value={settings.endInput}
              error={invalid ? t("examWorkspace.publish.scheduleInvalidOrder", "結束時間必須晚於開始時間") : undefined}
              onChange={(event) => settings.changeSchedule("endTime", event.target.value)} />
          </div>
          <div className={styles.quick}>
            {QUICK_DURATIONS.map((value) => (
              <Button key={value} size="sm" onClick={() => void settings.applyQuickDuration(value)}>
                {t("examWorkspace.publish.quickDuration", "{{minutes}} 分鐘", { minutes: value })}
              </Button>
            ))}
          </div>
        </div>
      )}
    </StepRow>
  );
}
