import { Fragment, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { StatusIndicator } from "@/shared/ui/kit";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { AnswerStrip, OutcomeLegend } from "./OutcomeBar";
import { DASH, totalText, useStudentOrder } from "./resultsView";
import { cellKey, kindRates, needsAttention, studentOutcomes, studentRate, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

export type StudentViewProps = {
  data: ResultsData;
  maxTotal: number;
  coding: boolean;
  appealing: ReadonlySet<string>;
  /** Abnormal events the proctoring recorded per student. */
  violations: ReadonlyMap<string, number>;
  selected: string | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onOpen(studentId: string, order: string[]): void;
  /** Paper exams only: open one answer for grading. */
  onOpenCell?(questionId: string, studentId: string): void;
};

/** The marks beside a name: a waiting appeal, and answers not graded yet. */
function StudentMarks({ student, data, appealing }: { student: ResultsStudent; data: ResultsData; appealing: ReadonlySet<string> }) {
  const { t } = useTranslation("contest");
  const pending = studentOutcomes(student.id, data).includes("pending");
  return (
    <>
      {appealing.has(student.id) && <StatusIndicator tone="warning" iconOnly>{t("examWorkspace.results.appealMark")}</StatusIndicator>}
      {pending && <StatusIndicator tone="neutral" iconOnly>{t("examWorkspace.results.pendingMark")}</StatusIndicator>}
    </>
  );
}

function stripLabels(student: ResultsStudent, data: ResultsData) {
  return data.questions.map((question) => {
    const cell = data.cells.get(cellKey(question.id, student.id));
    const score = cell?.answered ? (cell.score === null ? "?" : formatScoreCompact(cell.score)) : "—";
    return question.label + " " + score + " / " + formatScoreCompact(question.maxScore);
  });
}

/** One row per student, lowest first: how each question kind went, one square per answer under its number, and the total. */
export function StudentList({ data, maxTotal, coding, appealing, violations, selected, highlight, onHover, onOpen, onOpenCell }: StudentViewProps) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const { students, order } = useStudentOrder(data);
  const mixed = new Set(data.questions.filter((question) => question.counted).map((question) => question.kind)).size > 1;
  const rated = (student: ResultsStudent) => studentRate(student.total, maxTotal);
  const flagged = students.filter((student) => needsAttention(rated(student))).length;
  const fine = students.filter((student) => rated(student) !== null && !needsAttention(rated(student))).length;
  const firstFlagged = students.findIndex((student) => needsAttention(rated(student)));
  const firstFine = students.findIndex((student) => rated(student) !== null && !needsAttention(rated(student)));
  // Every strip shares one column per question, so a question's squares line up down the list under its number.
  const columns = { "--questions": data.questions.length } as CSSProperties;
  return (
    <div className={styles.listZone} style={columns}>
      <div className={styles.listLegend}><OutcomeLegend /></div>
      <div className={[styles.row, styles.studentRow, styles.listHead].join(" ")} data-list-head aria-hidden="true">
        <span />
        <span />
        <span className={styles.stripHead}>{data.questions.map((question) => <span key={question.id}>{question.label}</span>)}</span>
        <span />
      </div>
      <ol className={styles.list} data-results-list>
        {students.map((student, index) => {
          const outcomes = studentOutcomes(student.id, data);
          const pending = outcomes.filter((outcome) => outcome === "pending").length;
          const events = violations.get(student.id) ?? 0;
          const notes = [
            ...(coding
              ? [t("examWorkspace.results.solvedPenalty", { solved: student.solved ?? 0, total: data.questions.length, penalty: student.penalty ?? 0 })]
              : mixed ? kindRates(student.id, data).map(({ kind, rate }) => t("examWorkspace.results.kindRate", { kind: kindLabel(kind), rate: Math.round(rate * 100) })) : []),
            ...(pending > 0 ? [t("examWorkspace.results.pendingCount", { count: pending })] : []),
          ];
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
                  {(notes.length > 0 || events > 0) && (
                    <span className={styles.rowMeta}>
                      {notes.map((note) => <span key={note}>{note}</span>)}
                      {events > 0 && <span data-tone="warning">{t("examWorkspace.results.violationCount", { count: events })}</span>}
                    </span>
                  )}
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
