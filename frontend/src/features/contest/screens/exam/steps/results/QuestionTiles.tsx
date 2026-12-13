import { useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { QUESTION_KIND_ICON, QuestionType, useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { composition, isScored, previewText, gradeBand, tileSpan, type ResultsData, type ResultsQuestion } from "./resultsModel";
import { questionTone, ratePercent } from "./resultsView";
import styles from "./ResultsLower.module.scss";

export type QuestionViewProps = {
  questions: ResultsQuestion[];
  data: ResultsData;
  openId: string | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onOpen(id: string): void;
  /** Set while hand-graded answers wait: a question with some left says how many and opens the workbench there. */
  onGrade?(id: string): void;
};

/** Every question as a tile in paper order; a question worth much more than the rest takes two tiles' width. */
export function QuestionTiles({ questions, data, openId, highlight, onHover, onOpen, onGrade }: QuestionViewProps) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const ordered = useMemo(() => [...questions.filter((q) => q.counted), ...questions.filter((q) => !q.counted)], [questions]);
  const points = useMemo(() => questions.filter((q) => q.counted).map((q) => q.maxScore), [questions]);
  return (
    <ol className={styles.tiles} data-results-list>
      {ordered.map((question, index) => {
        const preview = previewText(question.prompt);
        const kind = kindLabel(question.kind);
        const rate = isScored(question) ? question.rate : null;
        const wide = question.counted && tileSpan(question.maxScore, points) === 2;
        const pending = onGrade ? composition(question, data).pending : 0;
        return (
          <li key={question.id} style={{ gridColumn: wide ? "span 2" : undefined, "--tile": Math.min(index, 30) } as CSSProperties}>
            <button type="button" className={styles.tile} aria-haspopup={pending > 0 ? undefined : "dialog"}
              aria-label={question.label + " " + (preview || kind)} aria-current={openId === question.id || undefined}
              data-tone={questionTone(question)} data-grade={gradeBand(rate)} data-hl={highlight === question.id || undefined}
              onClick={() => (pending > 0 && onGrade ? onGrade(question.id) : onOpen(question.id))} onMouseEnter={() => onHover(question.id)} onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(question.id)} onBlur={() => onHover(null)}>
              <span className={styles.tileHead}>
                <span className={styles.tileNumber}>{question.label}</span>
                {/* An icon tells the kinds apart at a glance; its name stays in the tooltip and the accessible name. */}
                <span className={styles.tileKind}>
                  {question.kind in QUESTION_KIND_ICON ? <QuestionType type={question.kind as QuestionKind} display="icon" /> : kind}
                </span>
                <span className={styles.tilePoints}>{t("examWorkspace.results.points", { score: formatScoreCompact(question.maxScore) })}</span>
              </span>
              <span className={styles.tilePrompt}>{preview || kind}</span>
              <span className={styles.tileRate}>{ratePercent(question)}</span>
              {pending > 0 && (
                <span className={styles.tileNote} data-status-tone="accent">
                  {t("examWorkspace.grade.questionPending", { count: pending })}
                </span>
              )}
              <span className={styles.tileBar} aria-hidden="true">
                {rate !== null && <i style={{ width: Math.min(1, Math.max(0, rate)) * 100 + "%" }} />}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
