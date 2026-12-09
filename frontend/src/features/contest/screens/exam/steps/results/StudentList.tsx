import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { AnswerStrip, OutcomeLegend } from "./OutcomeBar";
import { StudentMarks, type StudentViewProps } from "./StudentTiles";
import { DASH, totalText, useStudentOrder } from "./resultsView";
import { cellKey, needsAttention, studentOutcomes, studentRate, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

function stripLabels(student: ResultsStudent, data: ResultsData) {
  return data.questions.map((question) => {
    const cell = data.cells.get(cellKey(question.id, student.id));
    const score = cell?.answered ? (cell.score === null ? "?" : formatScoreCompact(cell.score)) : "—";
    return question.label + " " + score + " / " + formatScoreCompact(question.maxScore);
  });
}

/** One row per student, lowest first: blanks and zeros, one square per answer, and the total in ink. */
export function StudentList({ data, maxTotal, coding, appealing, selected, highlight, onHover, onOpen, onOpenCell }: StudentViewProps) {
  const { t } = useTranslation("contest");
  const { students, order } = useStudentOrder(data);
  const rated = (student: ResultsStudent) => studentRate(student.total, maxTotal);
  const flagged = students.filter((student) => needsAttention(rated(student))).length;
  const fine = students.filter((student) => rated(student) !== null && !needsAttention(rated(student))).length;
  const firstFlagged = students.findIndex((student) => needsAttention(rated(student)));
  const firstFine = students.findIndex((student) => rated(student) !== null && !needsAttention(rated(student)));
  return (
    <div className={styles.listZone}>
      <div className={styles.listLegend}><OutcomeLegend /></div>
      <ol className={styles.list} data-results-list>
        {students.map((student, index) => {
          const outcomes = studentOutcomes(student.id, data);
          const blank = outcomes.filter((outcome) => outcome === "blank").length;
          const zero = outcomes.filter((outcome) => outcome === "zero").length;
          return (
            <Fragment key={student.id}>
              {index === firstFlagged && (
                <li className={styles.split} data-tone="attention">{t("examWorkspace.results.groupAttention", { count: flagged })}</li>
              )}
              {index === firstFine && <li className={styles.split}>{t("examWorkspace.results.groupFine", { count: fine })}</li>}
              <li className={[styles.row, styles.studentRow].join(" ")} data-hl={highlight === student.id || undefined}
                data-selected={selected === student.id || undefined}
                onClick={() => onOpen(student.id, order)} onMouseEnter={() => onHover(student.id)} onMouseLeave={() => onHover(null)}>
                <span className={styles.rowNumber}>{coding ? (student.rank ?? DASH) : index + 1}</span>
                <span className={styles.rowBody}>
                  <span className={styles.studentName}>
                    <button type="button" className={styles.rowLink} aria-label={student.name} aria-current={selected === student.id || undefined}
                      onClick={(event) => { event.stopPropagation(); onOpen(student.id, order); }}
                      onFocus={() => onHover(student.id)} onBlur={() => onHover(null)}>{student.name}</button>
                    <StudentMarks student={student} data={data} appealing={appealing} />
                  </span>
                  <span className={styles.rowMeta}>
                    {coding
                      ? <span>{t("examWorkspace.results.solvedPenalty", { solved: student.solved ?? 0, total: data.questions.length, penalty: student.penalty ?? 0 })}</span>
                      : <span>{t("examWorkspace.results.studentCounts", { blank, zero })}</span>}
                  </span>
                </span>
                <AnswerStrip outcomes={outcomes} labels={stripLabels(student, data)}
                  onCell={onOpenCell ? (cell) => onOpenCell(data.questions[cell].id, student.id) : undefined} />
                <span className={styles.rowScore}>{totalText(student.total)}<small>/ {formatScoreCompact(maxTotal)}</small></span>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
