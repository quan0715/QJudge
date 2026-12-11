import { useTranslation } from "react-i18next";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { StatusIndicator } from "@/shared/ui/kit";
import { formatTicketEndpoint } from "./prepareModel";
import styles from "./PrepareBlocks.module.scss";

type ScheduleSummaryProps = {
  startTime: string;
  endTime: string;
  /** A draft whose window has already closed: still publishable, but marked. */
  endsInPast: boolean;
};

/** The folded window: its times in big figures with the date and length, or 未設定 where it is unset. */
export function ScheduleSummary({ startTime, endTime, endsInPast }: ScheduleSummaryProps) {
  const { t, i18n } = useTranslation("contest");
  const start = formatTicketEndpoint(startTime, i18n.language);
  const end = formatTicketEndpoint(endTime, i18n.language);
  const minutes = computeExamDurationMinutes(startTime, endTime);
  const invalid = minutes !== null && minutes <= 0;
  const unset = !start || !end;
  const date = (endpoint: NonNullable<typeof start>) => endpoint.date.slice(5) + (endpoint.weekday ? "（" + endpoint.weekday + "）" : "");
  const tone = unset ? "unset" : invalid ? "danger" : endsInPast ? "warning" : undefined;
  const notSet = t("examWorkspace.prepare.path.notSet", "未設定");

  const crosses = Boolean(start && end && start.date !== end.date);
  const length = minutes !== null && minutes > 0 ? formatExamDuration(minutes, t) : "";
  const endpoint = (value: typeof start) => (
    <span data-endpoint="" className={styles.endpoint}>
      {crosses && value && <span className={styles.endpointDate}>{date(value)}</span>}
      <span>{value?.time ?? notSet}</span>
    </span>
  );

  return (
    <div className={styles.window}>
      <p className={styles.windowFigures} data-tone={tone}>
        {!start && !end ? <span>{notSet}</span> : (
          <>
            {endpoint(start)}
            <span className={styles.arrow} aria-hidden="true">→</span>
            {endpoint(end)}
          </>
        )}
      </p>
      {(start || end) && (
        <span className={styles.meta}>
          {crosses ? length : [start || end ? date((start ?? end)!) : "", length].filter(Boolean).join(" · ")}
        </span>
      )}
      {endsInPast && !invalid && !unset && (
        <StatusIndicator {...CHECK_STATUS.warning} iconOnly>{t("examWorkspace.prepare.path.endsInPast", "結束時間已過")}</StatusIndicator>
      )}
    </div>
  );
}
