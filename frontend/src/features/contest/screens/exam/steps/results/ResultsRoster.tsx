import { useTranslation } from "react-i18next";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import GradeAppealStatusTag from "../../../../components/GradeAppealStatusTag";
import { sortAppeals } from "../../../../domain/gradeAppeals";
import { cellKey, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsRoster.module.scss";

type ResultsRosterProps = {
  data: ResultsData;
  ranked: boolean;
  appeals?: GradeAppeal[];
  /** Full mark for the total bar; defaults to the counted questions' points. */
  maxTotal?: number;
  onOpenStudent(studentId: string): void;
};

const HEAD_CLASS: Record<string, string | undefined> = {
  rank: styles.rank,
  student: styles.student,
  total: styles.total,
  bar: styles.barColumn,
  appealColumn: styles.appeal,
};

/** One row per student: the total and how far each one got, without per-question scores. */
export function ResultsRoster({ data, ranked, appeals, maxTotal: fullMark, onOpenStudent }: ResultsRosterProps) {
  const { t } = useTranslation("contest");
  const { questions, cells } = data;
  // Questions left out of the total are left out here too, so the roster agrees with the heatmap.
  const counted = questions.filter((question) => question.counted);
  const maxTotal = fullMark || counted.reduce((sum, question) => sum + question.maxScore, 0);
  const columns = ranked
    ? ["rank", "student", "total", "bar", "solved", "submissionsColumn"]
    : ["student", "total", "bar", "answeredColumn", "ungradedColumn", ...(appeals ? ["appealColumn"] : [])];

  function counts(student: ResultsStudent) {
    let answered = 0;
    let ungraded = 0;
    for (const question of counted) {
      const cell = cells.get(cellKey(question.id, student.id));
      if (!cell?.answered) continue;
      answered += 1;
      if (cell.score === null) ungraded += 1;
    }
    return { answered, ungraded };
  }

  function appealOf(student: ResultsStudent) {
    return sortAppeals((appeals ?? []).filter((appeal) => String(appeal.student_id) === student.id))[0];
  }

  return (
    <div className={styles.scroller}>
      <table className={styles.table}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} className={HEAD_CLASS[column] ?? styles.number}>{column === "bar" ? "" : t("examWorkspace.results." + column)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.students.map((student) => {
            const ratio = student.total !== null && maxTotal > 0 ? Math.min(1, Math.max(0, student.total / maxTotal)) : null;
            const { answered, ungraded } = ranked ? { answered: 0, ungraded: 0 } : counts(student);
            const appeal = ranked ? undefined : appealOf(student);
            return (
              <tr key={student.id}>
                {ranked && <td className={styles.rank}>{student.rank ?? ""}</td>}
                <td className={styles.student}>
                  <button type="button" onClick={() => onOpenStudent(student.id)}>{student.name}</button>
                </td>
                <td className={styles.total} data-total>{student.total === null ? "" : formatScoreCompact(student.total)}</td>
                <td className={styles.barColumn} data-bar>
                  {ratio !== null && <span className={styles.bar} aria-hidden="true"><i style={{ width: ratio * 100 + "%" }} /></span>}
                </td>
                {ranked ? <>
                  <td className={styles.number}>{(student.solved ?? 0) + "/" + questions.length}</td>
                  <td className={styles.number}>{student.submissions ?? 0}</td>
                </> : <>
                  <td className={styles.number}>{answered + "/" + counted.length}</td>
                  <td className={styles.number} data-waiting={ungraded > 0 || undefined}>{ungraded ? ungraded : "—"}</td>
                  {appeals && <td className={styles.appeal}>{appeal && <GradeAppealStatusTag appeal={appeal} />}</td>}
                </>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
