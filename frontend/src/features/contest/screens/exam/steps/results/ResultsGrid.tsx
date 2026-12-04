import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { cellKey, rateStep, type ResultsCell, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsGrid.module.scss";

type ResultsGridProps = {
  data: ResultsData;
  mode: "table" | "heat";
  ranked: boolean;
  onJump(questionId: string): void;
  onOpenStudent(studentId: string): void;
  onOpenCell?(questionId: string, studentId: string): void;
};

type CellTone = "empty" | "zero" | "pending" | "scored";

function tone(cell: ResultsCell | undefined): CellTone {
  if (!cell?.answered) return "empty";
  if (cell.pending) return "pending";
  return cell.score === 0 ? "zero" : "scored";
}

/** Students by questions, as numbers (table) or as colour (heatmap). */
export function ResultsGrid({ data, mode, ranked, onJump, onOpenStudent, onOpenCell }: ResultsGridProps) {
  const { t } = useTranslation("contest");
  const coding = data.questions.some((question) => question.kind === "coding");

  function tableText(student: ResultsStudent, cell: ResultsCell | undefined) {
    if (student.total === null) return "";
    if (!cell?.answered) return "—";
    if (cell.pending) return t("examWorkspace.results.pending");
    if (cell.status && cell.status !== "AC" && cell.score === 0) return cell.status;
    return cell.score === null ? "—" : formatScoreCompact(cell.score);
  }

  function heatTitle(student: ResultsStudent, label: string, cell: ResultsCell | undefined) {
    const score = cell?.score === null || cell?.score === undefined ? "—" : formatScoreCompact(cell.score);
    const max = formatScoreCompact(cell?.max ?? 0);
    if (!coding) return t("examWorkspace.results.cellTitle", { student: student.name, question: label, score, max });
    const status = !cell?.answered ? t("examWorkspace.results.notSubmitted") : cell.pending ? t("examWorkspace.results.pending") : cell.status ?? "";
    return t("examWorkspace.results.cellTitleCoding", { student: student.name, question: label, status, score, max, tries: cell?.tries ?? 0 });
  }

  return (
    <div className={styles.root}>
      {mode === "heat" && (
        <ul className={styles.legend}>
          <li><i data-tone="empty" />{t("examWorkspace.results.legendUnanswered")}</li>
          <li><i data-tone="zero" />{t("examWorkspace.results.legendZero")}</li>
          <li><i data-tone="scored" data-step="3" />{t("examWorkspace.results.legendPartial")}</li>
          <li><i data-tone="scored" data-step="5" />{t("examWorkspace.results.legendFull")}</li>
          {coding && <li><i data-tone="pending" />{t("examWorkspace.results.legendPending")}</li>}
        </ul>
      )}
      <div className={styles.scroller}>
        <table className={styles.table} data-mode={mode}>
          <thead>
            <tr>
              {ranked && <th className={styles.rank}>{t("examWorkspace.results.rank")}</th>}
              <th className={styles.student}>{t("examWorkspace.results.student")}</th>
              {data.questions.map((question) => (
                <th key={question.id} className={styles.question}>
                  <button type="button" onClick={() => onJump(question.id)}>{question.label}</button>
                </th>
              ))}
              <th className={styles.total}>{t("examWorkspace.results.total")}</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((student) => (
              <tr key={student.id}>
                {ranked && <td className={styles.rank}>{student.rank ?? ""}</td>}
                <td className={styles.student}>
                  <button type="button" onClick={() => onOpenStudent(student.id)}>{student.name}</button>
                </td>
                {data.questions.map((question) => {
                  // A question that does not count shows as unanswered, so the colours agree with the totals.
                  const cell = question.counted ? data.cells.get(cellKey(question.id, student.id)) : undefined;
                  const cellTone = tone(cell);
                  if (mode === "table") {
                    return <td key={question.id} className={styles.value} data-tone={cellTone}>{tableText(student, cell)}</td>;
                  }
                  const step = cellTone === "scored" && cell && cell.max > 0 && cell.score !== null ? rateStep(cell.score / cell.max) : 0;
                  const title = heatTitle(student, question.label, cell);
                  return (
                    <td key={question.id} className={styles.heat}>
                      {onOpenCell
                        ? <button type="button" className={styles.swatch} data-tone={cellTone} data-step={step} title={title} aria-label={title}
                            onClick={() => onOpenCell(question.id, student.id)} />
                        : <span className={styles.swatch} data-tone={cellTone} data-step={step} title={title} />}
                    </td>
                  );
                })}
                <td className={styles.total}>{student.total === null ? "" : formatScoreCompact(student.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
