import React from "react";
import { useTranslation } from "react-i18next";
import { Download, Report } from "@/shared/ui/kit/TeacherIcons";
import type { ClassroomGradebook } from "@/core/entities/classroom.entity";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Button } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./GradebookTable.module.scss";

interface GradebookTableProps {
  gradebook: ClassroomGradebook;
  onExport: () => void;
  exporting: boolean;
}

const averageScore = (
  gradebook: ClassroomGradebook,
  contestId: string,
): number | null => {
  const scores = gradebook.students
    .map((student) => student.scores[contestId] ?? null)
    .filter((score): score is number => score !== null);
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
};

export const GradebookTable: React.FC<GradebookTableProps> = ({
  gradebook,
  onExport,
  exporting,
}) => {
  const { t } = useTranslation("classroom");
  const { contests, students } = gradebook;
  const isEmpty = contests.length === 0 || students.length === 0;
  const assignments = new Map(contests.map((c) =>
    [c.id, c.assignedStudentIds ? new Set(c.assignedStudentIds) : null] as const));
  const notAttempted = (
    <span role="img" aria-label={t("gradebook.notAttempted", "未參加")}>
      —
    </span>
  );

  return (
    <section className={styles.section} aria-labelledby="gradebook-title">
      <header className={styles.head}>
        <div>
          <h2 id="gradebook-title" className={styles.title}>{t("gradebook.title", "成績總表")}</h2>
          <p className={styles.summary}>
            {t("gradebook.summary", "學生 {{students}} 人 · 考試 {{contests}} 場", {
              students: students.length,
              contests: contests.length,
            })}
          </p>
        </div>
        <Button kind="secondary" disabled={isEmpty || exporting} onClick={onExport}>
          <Download size={16} aria-hidden="true" />
          {t("gradebook.export", "匯出 CSV")}
        </Button>
      </header>
      {isEmpty ? (
        <EmptyState icon={Report} description={t("gradebook.empty", "目前沒有學生或考試")} />
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={`${styles.sticky} ${styles.accountColumn}`}>
                  {t("gradebook.colUsername", "帳號")}
                </th>
                <th scope="col" className={`${styles.sticky} ${styles.nameColumn}`}>
                  {t("gradebook.colDisplayName", "姓名")}
                </th>
                {contests.map((contest) => (
                  <th key={contest.id} scope="col" className={styles.contestColumn}>
                    {contest.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.userId}>
                  <td className={`${styles.sticky} ${styles.accountColumn}`} title={student.username}>
                    {student.username}
                  </td>
                  <td className={`${styles.sticky} ${styles.nameColumn}`} title={student.displayName || undefined}>
                    {student.displayName}
                  </td>
                  {contests.map((contest) => {
                    const score = student.scores[contest.id] ?? null;
                    const unassigned = score === null && assignments.get(contest.id)?.has(student.userId) === false;
                    return (
                      <td key={contest.id} className={styles.score}>
                        {unassigned ? t("gradebook.unassigned", "未指派") : score === null ? notAttempted : formatScoreCompact(score)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={styles.averageRow}>
                <td className={`${styles.sticky} ${styles.accountColumn}`}>{t("gradebook.average", "平均")}</td>
                <td className={`${styles.sticky} ${styles.nameColumn}`} />
                {contests.map((contest) => {
                  const average = averageScore(gradebook, contest.id);
                  return (
                    <td key={contest.id} className={styles.score}>
                      {average === null ? notAttempted : formatScoreCompact(average)}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
