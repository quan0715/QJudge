import { ChevronRight } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { translateVerdict } from "@/core/config/status.config";
import type { Submission } from "@/core/entities/submission.entity";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import { getLanguageLabel } from "@/shared/utils/format";
import styles from "./SubmissionTable.module.scss";

interface SubmissionTableProps {
  submissions: Submission[];
  onViewDetails: (submissionId: string) => void;
}

function tone(status: Submission["status"]): StatusTone {
  if (status === "AC" || status === "passed") return "success";
  if (status === "judging") return "accent";
  if (["pending", "NS", "info"].includes(status)) return "neutral";
  return "danger";
}

export function SubmissionTable({ submissions, onViewDetails }: SubmissionTableProps) {
  const { t } = useTranslation();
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
        const waiting = row.status === "pending" || row.status === "judging";
        const verdict = row.status === "pending" ? t("solver.queued", "排隊中")
          : row.status === "judging" ? t("solver.judging", "判題中") : translateVerdict(t, row.status);
        const timestamp = Date.parse(row.createdAt);
        return (
          <button key={row.id} type="button" className={styles.row} onClick={() => onViewDetails(row.id)}>
            <span title={row.status}><StatusIndicator tone={tone(row.status)}>{verdict}</StatusIndicator></span>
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
