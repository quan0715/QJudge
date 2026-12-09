import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { isScored, needsAttention, previewText, rampLevel, tileSpan, type ResultsData, type ResultsQuestion } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

export type QuestionViewProps = {
  questions: ResultsQuestion[];
  data: ResultsData;
  openId: string | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onOpen(id: string): void;
};

export const DASH = "—";

/** Tone of a question's mark: no score, below the attention line, or on the blue ramp. */
export function questionTone(question: ResultsQuestion) {
  if (!isScored(question)) return "none";
  return needsAttention(question.rate) ? "attention" : "ramp";
}

export const ratePercent = (question: ResultsQuestion) => isScored(question) ? Math.round((question.rate as number) * 100) + "%" : DASH;

/** Every question as a tile in paper order; a question worth much more than the rest takes two tiles' width. */
export function QuestionTiles({ questions, openId, highlight, onHover, onOpen }: QuestionViewProps) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const ordered = useMemo(() => [...questions.filter((q) => q.counted), ...questions.filter((q) => !q.counted)], [questions]);
  const points = useMemo(() => questions.filter((q) => q.counted).map((q) => q.maxScore), [questions]);
  return (
    <ol className={styles.tiles} data-results-list>
      {ordered.map((question) => {
        const preview = previewText(question.prompt);
        const kind = kindLabel(question.kind);
        const rate = isScored(question) ? question.rate : null;
        const wide = question.counted && tileSpan(question.maxScore, points) === 2;
        return (
          <li key={question.id} style={wide ? { gridColumn: "span 2" } : undefined}>
            <button type="button" className={styles.tile} aria-haspopup="dialog"
              aria-label={question.label + " " + (preview || kind)} aria-current={openId === question.id || undefined}
              data-tone={questionTone(question)} data-level={rampLevel(rate)} data-hl={highlight === question.id || undefined}
              onClick={() => onOpen(question.id)} onMouseEnter={() => onHover(question.id)} onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(question.id)} onBlur={() => onHover(null)}>
              <span className={styles.tileHead}>
                <span className={styles.tileNumber}>{question.label}</span>
                <span>{t("examWorkspace.results.kindPoints", { kind, points: formatScoreCompact(question.maxScore) })}</span>
              </span>
              <span className={styles.tilePrompt}>{preview || kind}</span>
              <span className={styles.tileRate}>{ratePercent(question)}</span>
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
