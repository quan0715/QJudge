import type { CSSProperties, ReactNode } from "react";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { AnswerStrip, OutcomeLegend } from "./OutcomeBar";
import { DASH, totalText, useStudentOrder } from "./resultsView";
import { cellKey, studentOutcomes, studentRate, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

export type StudentViewProps = {
  data: ResultsData;
  maxTotal: number;
  coding: boolean;
  appealing: ReadonlySet<string>;
  /** Account names by student, shown under a display name that differs. */
  usernames: ReadonlyMap<string, string>;
  selected: string | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onOpen(studentId: string, order: string[]): void;
  /** Paper exams only: open one answer for grading. */
  onOpenCell?(questionId: string, studentId: string): void;
  /** What narrows the list, shown at the start of the legend row. */
  filter?: ReactNode;
};

function stripLabels(student: ResultsStudent, data: ResultsData) {
  return data.questions.map((question) => {
    const cell = data.cells.get(cellKey(question.id, student.id));
    const score = cell?.answered ? (cell.score === null ? "?" : formatScoreCompact(cell.score)) : "—";
    return question.label + " " + score + " / " + formatScoreCompact(question.maxScore);
  });
}

/** One row per student, lowest first: the name, one square per answer, and the total. */
export function StudentList({ data, maxTotal, coding, appealing, usernames, selected, highlight, onHover, onOpen, onOpenCell, filter }: StudentViewProps) {
  const { t } = useTranslation("contest");
  const { students, order } = useStudentOrder(data);
  return (
    <div className={styles.listZone}>
      <div className={styles.listLegend} data-list-legend>{filter}<OutcomeLegend /></div>
      <ol className={styles.list} data-results-list>
        {students.map((student, index) => {
          const outcomes = studentOutcomes(student.id, data);
          const username = usernames.get(student.id);
          const appeal = appealing.has(student.id);
          const rate = studentRate(student.total, maxTotal);
          return (
              <li key={student.id} className={[styles.row, styles.studentRow].join(" ")} data-hl={highlight === student.id || undefined}
                style={{ "--row": Math.min(index, 30) } as CSSProperties}
                data-selected={selected === student.id || undefined}
                onClick={() => onOpen(student.id, order)} onMouseEnter={() => onHover(student.id)} onMouseLeave={() => onHover(null)}>
                <span className={styles.rowNumber}>{coding ? (student.rank ?? DASH) : index + 1}</span>
                <span className={styles.rowBody}>
                  <button type="button" className={styles.rowLink} aria-label={student.name} aria-current={selected === student.id || undefined}
                    onClick={(event) => { event.stopPropagation(); onOpen(student.id, order); }}
                    onFocus={() => onHover(student.id)} onBlur={() => onHover(null)}>{student.name}</button>
                  {((username && username !== student.name) || appeal) && (
                    <span className={styles.rowMeta}>
                      {username && username !== student.name && <span>{username}</span>}
                      {appeal && <span data-tone="warning">{t("examWorkspace.results.appealMark")}</span>}
                    </span>
                  )}
                </span>
                <AnswerStrip outcomes={outcomes} labels={stripLabels(student, data)}
                  onCell={onOpenCell ? (cell) => onOpenCell(data.questions[cell].id, student.id) : undefined} />
                {/* Every row shares the full score, so its share says more than repeating it; out of 100 the share is the total itself. */}
                <span className={styles.rowScore}>
                  {totalText(student.total)}
                  {rate !== null && maxTotal !== 100 && <small>{Math.round(rate * 100)}%</small>}
                </span>
              </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Placeholder rows in the list's own grid, shown while the scores load. */
export function StudentListSkeleton() {
  return (
    <div className={styles.listZone} aria-hidden="true">
      {/* Holds the legend row's place, so the rows do not move when the real list arrives. */}
      <div className={styles.listLegend}><span className={styles.legendHold} /></div>
      <ol className={styles.list} data-results-skeleton>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className={[styles.row, styles.studentRow, styles.skeletonRow].join(" ")}>
            <SkeletonLine size="sm" width={20} />
            <SkeletonLine size="sm" width={`${48 + ((index * 17) % 36)}%`} />
            <SkeletonBlock height={14} />
            <SkeletonLine size="lg" width={56} />
          </li>
        ))}
      </ol>
    </div>
  );
}
