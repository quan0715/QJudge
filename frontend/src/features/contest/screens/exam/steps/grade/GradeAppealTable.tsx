import { useTranslation } from "react-i18next";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import GradeAppealStatusTag from "@/features/contest/components/GradeAppealStatusTag";
import { plainPromptPreview } from "../prepare/prepareModel";
import styles from "./GradeDashboard.module.scss";

const APPEAL_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatAppealUpdated(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? APPEAL_TIME_FORMAT.format(new Date(ms)) : "—";
}

interface GradeAppealTableProps {
  appeals: readonly GradeAppeal[];
  onStudent: (appeal: GradeAppeal) => void;
  onReview: (appeal: GradeAppeal) => void;
}

export function GradeAppealTable({ appeals, onStudent, onReview }: GradeAppealTableProps) {
  const { t } = useTranslation("contest");
  return (
    <div className={styles.appealTableWrap}>
      <table className={styles.appealTable}>
        <thead>
          <tr>
            <th>{t("examWorkspace.grade.appealColumns.student", "考生")}</th>
            <th>{t("examWorkspace.grade.appealColumns.question", "題目")}</th>
            <th>{t("examWorkspace.grade.appealColumns.status", "爭議狀態")}</th>
            <th>{t("examWorkspace.grade.appealColumns.updated", "最後更新")}</th>
            <th className={styles.appealColAction}>
              {t("examWorkspace.grade.appealColumns.action", "操作")}
            </th>
          </tr>
        </thead>
        <tbody>
          {appeals.map((appeal) => {
            const label = appeal.question_label || String(appeal.question_order + 1);
            return (
              <tr key={appeal.id}>
                <td>
                  <button
                    type="button"
                    className={styles.studentLink}
                    onClick={() => onStudent(appeal)}
                  >
                    {appeal.student_username}
                  </button>
                </td>
                <td>
                  <span className={styles.appealQuestionCell}>
                    <span className={styles.appealQuestionLabel}>{label}.</span>
                    <span className={styles.appealQuestionPrompt}>
                      {plainPromptPreview(appeal.question_prompt)}
                    </span>
                  </span>
                </td>
                <td>
                  <GradeAppealStatusTag appeal={appeal} />
                </td>
                <td>
                  <span className={styles.appealUpdated}>
                    {formatAppealUpdated(appeal.last_message_at)}
                  </span>
                </td>
                <td className={styles.appealColAction}>
                  <button
                    type="button"
                    className={styles.appealInlineAction}
                    onClick={() => onReview(appeal)}
                  >
                    {t("examWorkspace.grade.reviewAppeal", "前往改分")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
