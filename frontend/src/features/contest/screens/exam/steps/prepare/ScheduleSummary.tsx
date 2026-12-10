import { useTranslation } from "react-i18next";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { StatusIndicator } from "@/shared/ui/kit";
import { formatTicketEndpoint } from "./prepareModel";
import { StepRow, StepToggle } from "./PrepareSteps";
import styles from "./PrepareSteps.module.scss";

type ScheduleSummaryProps = {
  startTime: string;
  endTime: string;
  current: boolean;
  /** A draft whose window has already closed: still publishable, but marked. */
  endsInPast: boolean;
  /** Opens the exam settings on the window. */
  onOpen(): void;
};

/** Step two: the exam's window in big figures, or 未設定 where it is unset; the settings page edits it. */
export function ScheduleSummary({ startTime, endTime, current, endsInPast, onOpen }: ScheduleSummaryProps) {
  const { t, i18n } = useTranslation("contest");
  const start = formatTicketEndpoint(startTime, i18n.language);
  const end = formatTicketEndpoint(endTime, i18n.language);
  const minutes = computeExamDurationMinutes(startTime, endTime);
  const invalid = minutes !== null && minutes <= 0;
  const unset = !start || !end;
  const date = (endpoint: NonNullable<typeof start>) => endpoint.date.slice(5) + (endpoint.weekday ? "（" + endpoint.weekday + "）" : "");
  const tone = unset ? "unset" : invalid ? "danger" : endsInPast ? "warning" : undefined;
  const notSet = t("examWorkspace.prepare.path.notSet", "未設定");

  return (
    <StepRow index={2} title={t("examWorkspace.prepare.path.schedule", "時段")} current={current}
      aside={<StepToggle onClick={onOpen}>{t("examWorkspace.prepare.path.setSchedule", "設定")} →</StepToggle>}>
      <div className={styles.window}>
        <button type="button" data-navigation="" className={styles.windowButton} onClick={onOpen}>
          <p className={styles.windowFigures} data-tone={tone}>
            {!start && !end ? <span>{notSet}</span> : (
              <>
                <span>{start?.time ?? notSet}</span>
                <span className={styles.arrow} aria-hidden="true">→</span>
                <span>{end?.time ?? notSet}</span>
              </>
            )}
          </p>
          {(start || end) && (
            <span className={styles.meta}>
              {start && end ? date(start) + (start.date !== end.date ? " – " + date(end) : "") : date((start ?? end)!)}
              {minutes !== null && minutes > 0 ? " · " + formatExamDuration(minutes, t) : ""}
            </span>
          )}
        </button>
        {endsInPast && !invalid && !unset && (
          <StatusIndicator {...CHECK_STATUS.warning} iconOnly>{t("examWorkspace.prepare.path.endsInPast", "結束時間已過")}</StatusIndicator>
        )}
      </div>
    </StepRow>
  );
}
