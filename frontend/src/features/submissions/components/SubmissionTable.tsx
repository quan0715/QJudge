import { isSubmissionInProgress } from "@/core/config/status.config";
import { ChevronRight } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { Submission } from "@/core/entities/submission.entity";
import { SubmissionStatus } from "@/shared/ui/submission/SubmissionStatus";
import { getLanguageLabel } from "@/shared/utils/format";
import styles from "./SubmissionTable.module.scss";

interface SubmissionTableProps {
  submissions: Submission[];
  onViewDetails: (submissionId: string) => void;
}

export function SubmissionTable({ submissions, onViewDetails }: SubmissionTableProps) {
  const { t: history, i18n } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding.history" });
  const date = new Intl.DateTimeFormat(i18n?.language, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });

  return (
    <div className={styles.list}>
      <div className={styles.head} aria-hidden="true">
        <span>{history("status")}</span>
        <span>{history("language")}</span>
        <span>{history("score")}</span>
        <span>{history("runtime")}</span>
        <span>{history("submitted")}</span>
      </div>
      {submissions.map(row => {
        const waiting = isSubmissionInProgress(row.status);
        const timestamp = Date.parse(row.createdAt);
        return (
          <button key={row.id} type="button" className={styles.row} onClick={() => onViewDetails(row.id)}>
            <SubmissionStatus status={row.status} />
            <span>{getLanguageLabel(row.language)}</span>
            <span className={styles.score}><span>{history("score")} </span>{row.score ?? "—"}</span>
            <span>{waiting || row.execTime == null ? "—" : row.execTime + " ms"}</span>
            <time dateTime={row.createdAt}>{Number.isFinite(timestamp) ? date.format(timestamp) : "—"}</time>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
