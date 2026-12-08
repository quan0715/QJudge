import { useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { cellKey, rateStep, type ResultsCell, type ResultsData, type ResultsQuestion, type ResultsStudent } from "./resultsModel";
import styles from "./ResultsHeat.module.scss";

type ResultsHeatProps = {
  data: ResultsData;
  ranked: boolean;
  /** Students whose appeal waits for the teacher. */
  appealing?: ReadonlySet<string>;
  onJump(questionId: string): void;
  onOpenStudent(studentId: string): void;
  /** The student open in the drawer, whose row stays marked. */
  selected?: string | null;
  onOpenCell?(questionId: string, studentId: string): void;
};

type Face = { tone: string; step?: number; main: ReactNode; sub?: ReactNode };

/** Column widths, slot gap included, matching the stylesheet's equal columns. */
const PAPER_COLUMN = 50;
const CODING_COLUMN = 74;
const NARROWEST = 28;

/** Each question's column grown or shrunk by its points, so the average column keeps the equal width. */
function weighedWidths(questions: ResultsQuestion[], base: number): Map<string, number> {
  const mean = questions.reduce((sum, question) => sum + question.maxScore, 0) / Math.max(1, questions.length);
  return new Map(questions.map((question) => [question.id, mean > 0 ? Math.max(NARROWEST, Math.round((base * question.maxScore) / mean)) : base]));
}

/** Students by questions as square cells that carry the score (paper) or the standings result (coding). */
export function ResultsHeat({ data, ranked, appealing, onJump, onOpenStudent, onOpenCell, selected }: ResultsHeatProps) {
  const { t } = useTranslation("contest");
  const coding = data.questions.some((question) => question.kind === "coding");
  const [weighed, setWeighed] = useState(false);
  const widths = weighed ? weighedWidths(data.questions, coding ? CODING_COLUMN : PAPER_COLUMN) : null;
  const columnStyle = (questionId: string): CSSProperties | undefined => {
    const width = widths?.get(questionId);
    return width === undefined ? undefined : { width, minWidth: width, maxWidth: width };
  };

  function paperFace(cell: ResultsCell | undefined): Face {
    if (!cell?.answered) return { tone: "empty", main: "—" };
    if (cell.score === null) return { tone: "ungraded", main: "?" };
    if (cell.score === 0) return { tone: "zero", main: "0" };
    return { tone: "scored", step: cell.max > 0 ? rateStep(cell.score / cell.max) : 0, main: formatScoreCompact(cell.score) };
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
    : [["empty", "legendUnanswered"], ["ungraded", "legendUngraded"], ["zero", "legendZero"], ["scored:3", "legendPartial"], ["scored:5", "legendFull"]];

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <ul className={styles.legend}>
          {legend.map(([tone, key]) => {
            const [name, step] = tone.split(":");
            return <li key={key}><i data-tone={name} data-step={step} />{t("examWorkspace.results." + key)}</li>;
          })}
        </ul>
        <div className={styles.widths} role="group" aria-label={t("examWorkspace.results.columnWidth")}>
          {([false, true] as const).map((option) => (
            <button key={String(option)} type="button" aria-pressed={weighed === option} onClick={() => setWeighed(option)}>
              {t(option ? "examWorkspace.results.columnsWeighted" : "examWorkspace.results.columnsEqual")}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.scroller}>
        <table className={styles.table} data-coding={coding || undefined} data-weighed={weighed || undefined}>
          <thead>
            <tr>
              {ranked && <th className={styles.rank}>{t("examWorkspace.results.rank")}</th>}
              <th className={styles.student}>{t("examWorkspace.results.student")}</th>
              {data.questions.map((question) => (
                <th key={question.id} className={styles.question} style={columnStyle(question.id)}>
                  <button type="button" onClick={() => onJump(question.id)}>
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
            {data.students.map((student) => (
              <tr key={student.id} aria-selected={student.id === selected || undefined}>
                {ranked && <td className={styles.rank}>{student.rank ?? ""}</td>}
                <td className={styles.student}>
                  <button type="button" onClick={() => onOpenStudent(student.id)}>{student.name}</button>
                  {appealing?.has(student.id) && <i className={styles.appeal} role="img" aria-label={t("examWorkspace.results.appealMark")}
                    title={t("examWorkspace.results.appealMark")} />}
                </td>
                {data.questions.map((question) => {
                  // A question that does not count shows as unanswered, so the colours agree with the totals.
                  const cell = question.counted ? data.cells.get(cellKey(question.id, student.id)) : undefined;
                  const face = coding ? codingFace(cell) : paperFace(cell);
                  const title = cellTitle(student, question, cell);
                  // Coding cells keep an empty second line so every score in a row sits on the same line.
                  const content = <><b>{face.main}</b>{(coding || face.sub) && <small>{face.sub}</small>}</>;
                  return (
                    <td key={question.id} className={styles.slot} style={columnStyle(question.id)}>
                      {onOpenCell
                        ? <button type="button" className={styles.cell} data-tone={face.tone} data-step={face.step} title={title} aria-label={title}
                            onClick={() => onOpenCell(question.id, student.id)}>{content}</button>
                        : <span className={styles.cell} data-tone={face.tone} data-step={face.step} title={title}>{content}</span>}
                    </td>
                  );
                })}
                <td aria-hidden="true" className={styles.fill} />
                {coding && <td className={styles.number}>{(student.solved ?? 0) + "/" + data.questions.length}</td>}
                {coding && <td className={styles.number}>{student.penalty ?? ""}</td>}
                <td className={styles.total}>{student.total === null ? "" : formatScoreCompact(student.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
