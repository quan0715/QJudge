import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StatusIndicator } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { needsAttention, rampLevel, sortStudents, studentOutcomes, studentRate, type ResultsData, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

export type StudentViewProps = {
  data: ResultsData;
  maxTotal: number;
  coding: boolean;
  appealing: ReadonlySet<string>;
  selected: string | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onOpen(studentId: string, order: string[]): void;
  /** Paper exams only: open one answer for grading. */
  onOpenCell?(questionId: string, studentId: string): void;
};

export const DASH = "—";

/** Students lowest first, with the order the drawer steps through. */
export function useStudentOrder(data: ResultsData) {
  return useMemo(() => {
    const students = sortStudents(data.students);
    return { students, order: students.map((student) => student.id) };
  }, [data.students]);
}

export function studentTone(student: ResultsStudent, maxTotal: number) {
  const rate = studentRate(student.total, maxTotal);
  if (rate === null) return "none";
  return needsAttention(rate) ? "attention" : "ramp";
}

/** The marks beside a name: a waiting appeal, and answers not graded yet. */
export function StudentMarks({ student, data, appealing }: { student: ResultsStudent; data: ResultsData; appealing: ReadonlySet<string> }) {
  const { t } = useTranslation("contest");
  const pending = studentOutcomes(student.id, data).includes("pending");
  return (
    <>
      {appealing.has(student.id) && <StatusIndicator tone="warning" iconOnly>{t("examWorkspace.results.appealMark")}</StatusIndicator>}
      {pending && <StatusIndicator tone="neutral" iconOnly>{t("examWorkspace.results.pendingMark")}</StatusIndicator>}
    </>
  );
}

export const totalText = (total: number | null) => total === null ? DASH : formatScoreCompact(total);

/** Every student as a tile, lowest total first, with the total in ink. */
export function StudentTiles({ data, maxTotal, appealing, selected, highlight, onHover, onOpen }: StudentViewProps) {
  const { students, order } = useStudentOrder(data);
  return (
    <ol className={[styles.tiles, styles.studentTiles].join(" ")} data-results-list>
      {students.map((student) => (
        <li key={student.id}>
          <button type="button" className={styles.tile} aria-label={student.name}
            aria-current={selected === student.id || undefined} data-hl={highlight === student.id || undefined}
            data-tone={studentTone(student, maxTotal)} data-level={rampLevel(studentRate(student.total, maxTotal))}
            onClick={() => onOpen(student.id, order)} onMouseEnter={() => onHover(student.id)} onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(student.id)} onBlur={() => onHover(null)}>
            <span className={styles.studentName}>
              <span>{student.name}</span>
              <StudentMarks student={student} data={data} appealing={appealing} />
            </span>
            <span className={styles.score}>{totalText(student.total)}<small>/ {formatScoreCompact(maxTotal)}</small></span>
          </button>
        </li>
      ))}
    </ol>
  );
}
