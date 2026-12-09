import { Fragment, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { cellKey, fitColumnWidths, gradeBand, needsAttention, sortStudents, studentRate, type ResultsCell, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsHeat.module.scss";

type ResultsHeatProps = {
  data: ResultsData;
  ranked: boolean;
  /** Students whose appeal waits for the teacher. */
  appealing?: ReadonlySet<string>;
  /** The full score, for the attention line between rows. */
  maxTotal: number;
  onOpenQuestion(questionId: string): void;
  onOpenStudent(studentId: string): void;
  /** The student open in the drawer, whose row stays marked. */
  selected?: string | null;
  onOpenCell?(questionId: string, studentId: string): void;
  highlight?: string | null;
  onHover?(id: string | null): void;
};

type Face = { tone: string; grade?: string; main: ReactNode; sub?: ReactNode };

/** Column widths, slot gap included: the preferred width, the floor for equal columns, and the floor for weighed ones. */
const PAPER_SIZES = { preferred: 50, minimum: 34, narrowest: 28 };
const CODING_SIZES = { preferred: 74, minimum: 58, narrowest: 40 };
/** Room the spare column keeps after the last question. */
const FILL_MIN = 20;

/** Students by questions as square cells that carry the score (paper) or the standings result (coding). */
export function ResultsHeat({ data, ranked, appealing, maxTotal, onOpenQuestion, onOpenStudent, onOpenCell, selected, highlight, onHover }: ResultsHeatProps) {
  const { t } = useTranslation("contest");
  const coding = data.questions.some((question) => question.kind === "coding");
  const [weighed, setWeighed] = useState(false);
  const [byRate, setByRate] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  // The question columns share what the page leaves after the name, rank and total columns, so the table scrolls with the page.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const measure = () => {
      const others = [...scroller.querySelectorAll<HTMLElement>("thead th:not([data-question])")]
        .reduce((sum, cell) => sum + cell.offsetWidth, 0);
      setAvailable(scroller.clientWidth > 0 ? Math.max(1, scroller.clientWidth - others - FILL_MIN) : 0);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [ranked, coding]);
  const questions = useMemo(() => byRate
    ? data.questions.map((question, index) => ({ question, index }))
      .sort((a, b) => (a.question.rate ?? Infinity) - (b.question.rate ?? Infinity) || a.index - b.index)
      .map(({ question }) => question)
    : data.questions, [data.questions, byRate]);
  const students = useMemo(() => sortStudents(data.students), [data.students]);
  const rate = (student: ResultsStudent) => studentRate(student.total, maxTotal);
  const firstFlagged = students.findIndex((student) => needsAttention(rate(student)));
  const firstFine = students.findIndex((student) => rate(student) !== null && !needsAttention(rate(student)));
  const flagged = students.filter((student) => needsAttention(rate(student))).length;
  const fine = students.filter((student) => rate(student) !== null && !needsAttention(rate(student))).length;
  const span = (ranked ? 1 : 0) + 1 + questions.length + 1 + (coding ? 2 : 0) + 1;
  const fit = fitColumnWidths(questions, available, weighed, coding ? CODING_SIZES : PAPER_SIZES);
  const columnStyle = (questionId: string): CSSProperties | undefined => {
    const width = fit.widths.get(questionId);
    return width === undefined ? undefined : { width, minWidth: width, maxWidth: width };
  };

  function paperFace(cell: ResultsCell | undefined): Face {
    if (!cell?.answered) return { tone: "empty", main: "—" };
    if (cell.score === null) return { tone: "ungraded", main: "?" };
    if (cell.score === 0) return { tone: "scored", grade: "low", main: "0" };
    return { tone: "scored", grade: cell.max > 0 ? gradeBand(cell.score / cell.max) : undefined, main: formatScoreCompact(cell.score) };
  }

  function codingFace(cell: ResultsCell | undefined): Face {
    if (!cell?.answered) return { tone: "empty", main: "" };
    if (cell.pending) return { tone: "pending", main: "…" };
    const tries = cell.tries ?? 0;
    const score = formatScoreCompact(cell.score ?? 0);
    if (cell.status === "AC") return { tone: "ac", main: score, sub: tries > 1 ? t("examWorkspace.results.tries", { count: tries }) : undefined };
    if ((cell.score ?? 0) > 0) return { tone: "partial", main: score, sub: (cell.status ?? "") + " · " + tries };
    return { tone: "fail", main: "−" + tries, sub: cell.status ?? undefined };
  }

  function cellTitle(student: ResultsStudent, question: ResultsQuestion, cell: ResultsCell | undefined) {
    const score = cell?.score === null || cell?.score === undefined ? "—" : formatScoreCompact(cell.score);
    const max = formatScoreCompact(cell?.max ?? question.maxScore);
    if (!coding) return t("examWorkspace.results.cellTitle", { student: student.name, question: question.label, score, max });
    const status = !cell?.answered ? t("examWorkspace.results.notSubmitted") : cell.pending ? t("examWorkspace.results.pending") : cell.status ?? "";
    return t("examWorkspace.results.cellTitleCoding", { student: student.name, question: question.label, status, score, max, tries: cell?.tries ?? 0 });
  }

  const legend = coding
    ? [["ac", "legendAccepted"], ["partial", "legendPartialPass"], ["fail", "legendFailed"], ["pending", "legendPending"]]
    : [["empty", "legendUnanswered"], ["ungraded", "legendUngraded"], ["scored:low", "gradeLow"], ["scored:mid", "gradeMid"], ["scored:pass", "gradePass"], ["scored:high", "gradeHigh"]];

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <ul className={styles.legend}>
          {legend.map(([tone, key]) => {
            const [name, grade] = tone.split(":");
            return <li key={key}><i data-tone={name} data-grade={grade} />{t("examWorkspace.results." + key)}</li>;
          })}
        </ul>
        <div className={styles.widths} role="group" aria-label={t("examWorkspace.results.columnOrder")}>
          {([false, true] as const).map((option) => (
            <button key={String(option)} type="button" aria-pressed={byRate === option} onClick={() => setByRate(option)}>
              {t(option ? "examWorkspace.results.columnsByRate" : "examWorkspace.results.columnsByOrder")}
            </button>
          ))}
        </div>
        <div className={styles.widths} role="group" aria-label={t("examWorkspace.results.columnWidth")}>
          {([false, true] as const).map((option) => (
            <button key={String(option)} type="button" aria-pressed={weighed === option} onClick={() => setWeighed(option)}>
              {t(option ? "examWorkspace.results.columnsWeighted" : "examWorkspace.results.columnsEqual")}
            </button>
          ))}
        </div>
      </div>
      <div ref={scrollerRef} className={styles.scroller} data-heat-scroller data-overflow={fit.overflow || undefined}>
        <table className={styles.table} data-coding={coding || undefined} data-weighed={weighed || undefined}>
          <thead>
            <tr>
              {ranked && <th className={styles.rank}>{t("examWorkspace.results.rank")}</th>}
              <th className={styles.student}>{t("examWorkspace.results.student")}</th>
              {questions.map((question) => (
                <th key={question.id} className={styles.question} data-question style={columnStyle(question.id)}>
                  <button type="button" onClick={() => onOpenQuestion(question.id)}>
                    <b>{question.label}</b>
                    <small>{t("examWorkspace.results.points", { score: formatScoreCompact(question.maxScore) })}</small>
                  </button>
                </th>
              ))}
              <th aria-hidden="true" className={styles.fill} />
              {coding && <th className={styles.number}>{t("examWorkspace.results.solved")}</th>}
              {coding && <th className={styles.number}>{t("examWorkspace.results.penalty")}</th>}
              <th className={styles.total}>{t("examWorkspace.results.total")}</th>
            </tr>
          </thead>
          <tbody>
            {students.map((student, index) => (
              <Fragment key={student.id}>
              {(index === firstFlagged || index === firstFine) && (
                <tr role="presentation" data-split={index === firstFlagged ? "attention" : "fine"} className={styles.split}>
                  <td colSpan={span}>{index === firstFlagged
                    ? t("examWorkspace.results.groupAttention", { count: flagged })
                    : t("examWorkspace.results.groupFine", { count: fine })}</td>
                </tr>
              )}
              <tr aria-selected={student.id === selected || undefined} data-hl={highlight === student.id || undefined}
                onMouseEnter={() => onHover?.(student.id)} onMouseLeave={() => onHover?.(null)}>
                {ranked && <td className={styles.rank}>{student.rank ?? ""}</td>}
                <td className={styles.student}>
                  <button type="button" onClick={() => onOpenStudent(student.id)}>{student.name}</button>
                  {appealing?.has(student.id) && <i className={styles.appeal} role="img" aria-label={t("examWorkspace.results.appealMark")}
                    title={t("examWorkspace.results.appealMark")} />}
                </td>
                {questions.map((question) => {
                  // A question that does not count shows as unanswered, so the colours agree with the totals.
                  const cell = question.counted ? data.cells.get(cellKey(question.id, student.id)) : undefined;
                  const face = coding ? codingFace(cell) : paperFace(cell);
                  const title = cellTitle(student, question, cell);
                  // Coding cells keep an empty second line so every score in a row sits on the same line.
                  const content = <><b>{face.main}</b>{(coding || face.sub) && <small>{face.sub}</small>}</>;
                  return (
                    <td key={question.id} className={styles.slot} style={columnStyle(question.id)}>
                      {onOpenCell
                        ? <button type="button" className={styles.cell} data-tone={face.tone} data-grade={face.grade} title={title} aria-label={title}
                            onClick={() => onOpenCell(question.id, student.id)}>{content}</button>
                        : <span className={styles.cell} data-tone={face.tone} data-grade={face.grade} title={title}>{content}</span>}
                    </td>
                  );
                })}
                <td aria-hidden="true" className={styles.fill} />
                {coding && <td className={styles.number}>{(student.solved ?? 0) + "/" + data.questions.length}</td>}
                {coding && <td className={styles.number}>{student.penalty ?? ""}</td>}
                <td className={styles.total}>{student.total === null ? "" : formatScoreCompact(student.total)}</td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
