import { useTranslation } from "react-i18next";
import { CHECK_STATUS } from "@/features/contest/constants/statusTones";
import { computeExamDurationMinutes, formatExamDuration } from "@/features/contest/domain/examPublishConfig";
import { StatusIndicator } from "@/shared/ui/kit";
import { DayLabel } from "@/shared/ui/kit/dateTime/DayLabel";
import { clockOf } from "@/shared/ui/kit/dateTime/localTime";
import line from "@/shared/ui/kit/dateTime/DateTime.module.scss";
import styles from "./PrepareBlocks.module.scss";

type ScheduleSummaryProps = {
  startTime: string;
  endTime: string;
  /** A draft whose window has already closed: still publishable, but marked. */
  endsInPast: boolean;
  /** The ends' names: 開始／結束時間 for a sitting, 開放／截止時間 for a flexible window. */
  captions?: { start: string; end: string };
  /** What to say under the figures, in place of the length. */
  meta?: string;
};

const parse = (iso: string) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

/** The folded window, written as the editor writes it: each end's day and time in big figures, or 未設定 where it is unset. */
export function ScheduleSummary({ startTime, endTime, endsInPast, captions, meta }: ScheduleSummaryProps) {
  const { t, i18n } = useTranslation("contest");
  const start = parse(startTime);
  const end = parse(endTime);
  const minutes = computeExamDurationMinutes(startTime, endTime);
  const invalid = minutes !== null && minutes <= 0;
  const unset = !start || !end;
  const tone = unset ? "unset" : invalid ? "danger" : endsInPast ? "warning" : undefined;
  const notSet = t("examWorkspace.prepare.path.notSet", "未設定");
  const length = minutes !== null && minutes > 0 ? formatExamDuration(minutes, t) : "";

  const endpoint = (date: Date | null, caption: string | undefined, withDay: boolean, last?: boolean) => (
    <div data-endpoint="" data-end={last ? "" : undefined} className={line.endpoint}>
      {caption && <span className={line.caption}>{caption}</span>}
      <span className={line.figures}>
        {date && withDay && <DayLabel date={date} locale={i18n.language} />}
        <span>{date ? clockOf(date) : notSet}</span>
      </span>
    </div>
  );

  return (
    <div className={styles.window}>
      <div className={line.line} data-tone={tone}>
        {!start && !end ? <span>{notSet}</span> : (
          <>
            {endpoint(start, captions?.start, true)}
            <span className={line.arrow} aria-hidden="true">→</span>
            {endpoint(end, captions?.end, true, true)}
          </>
        )}
      </div>
      {(meta || length) && <span className={styles.meta}>{meta || length}</span>}
      {endsInPast && !invalid && !unset && (
        <StatusIndicator {...CHECK_STATUS.warning} iconOnly>{t("examWorkspace.prepare.path.endsInPast", "結束時間已過")}</StatusIndicator>
      )}
    </div>
  );
}
