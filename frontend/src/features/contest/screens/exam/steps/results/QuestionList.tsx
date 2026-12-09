import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlushToolbar, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { CompositionBar, OutcomeLegend } from "./OutcomeBar";
import type { QuestionViewProps } from "./QuestionTiles";
import { DASH, questionTone, ratePercent } from "./resultsView";
import { composition, gradeBand, isScored, needsAttention, previewText, questionAnchor, sortOverview, type OverviewSort, type ResultsQuestion } from "./resultsModel";
import styles from "./ResultsLower.module.scss";

const SORTS: OverviewSort[] = ["rate", "order", "unanswered", "zero"];

const attention = (question: ResultsQuestion) => isScored(question) && needsAttention(question.rate);

/** One row per question with how the class split across outcomes; sorted by score rate it splits at the attention line. */
export function QuestionList({ questions, data, openId, highlight, onHover, onOpen }: QuestionViewProps) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const [sort, setSort] = useState<OverviewSort>("rate");
  const rows = useMemo(() => sortOverview(questions, sort), [questions, sort]);
  const flagged = rows.filter(attention).length;
  const fine = rows.filter((question) => isScored(question) && !attention(question)).length;
  const firstFine = rows.findIndex((question) => isScored(question) && !attention(question));
  const firstFlagged = rows.findIndex(attention);
  return (
    <div className={styles.listZone}>
      <FlushToolbar label={t("examWorkspace.results.sortLabel")}>
        {SORTS.map((key) => (
          <ToolbarSegment key={key} aria-pressed={sort === key} selected={sort === key} onClick={() => setSort(key)}>
            {t("examWorkspace.results.sort." + key)}
          </ToolbarSegment>
        ))}
        <ToolbarSpacer />
        <div className={styles.legendSlot}><OutcomeLegend /></div>
      </FlushToolbar>
      <ol className={styles.list} data-results-list>
        {rows.map((question, index) => {
          const preview = previewText(question.prompt);
          const kind = kindLabel(question.kind);
          const counts = composition(question, data);
          return (
            <Fragment key={question.id}>
              {sort === "rate" && index === firstFlagged && (
                <li className={styles.split} data-tone="attention">{t("examWorkspace.results.groupAttention", { count: flagged })}</li>
              )}
              {sort === "rate" && index === firstFine && (
                <li className={styles.split}>{t("examWorkspace.results.groupFine", { count: fine })}</li>
              )}
              <li id={questionAnchor(question.id)}>
                <button type="button" className={styles.row} aria-haspopup="dialog"
                  aria-label={question.label + " " + (preview || kind)} aria-current={openId === question.id || undefined}
                  data-hl={highlight === question.id || undefined}
                  onClick={() => onOpen(question.id)} onMouseEnter={() => onHover(question.id)} onMouseLeave={() => onHover(null)}
                  onFocus={() => onHover(question.id)} onBlur={() => onHover(null)}>
                  <span className={styles.rowNumber}>{question.label}</span>
                  <span className={styles.rowBody}>
                    <span className={styles.rowTitle}>{preview || kind}</span>
                    <span className={styles.rowMeta}>
                      <span>{kind}</span>
                      <span>{t("examWorkspace.results.outcomeCounts", { full: counts.full, zero: counts.zero, blank: counts.blank })}</span>
                    </span>
                  </span>
                  <span className={styles.rowAverage}>
                    {isScored(question) ? formatScoreCompact(question.average as number) + " / " + formatScoreCompact(question.maxScore) : DASH}
                  </span>
                  <CompositionBar counts={counts} />
                  <span className={styles.rateChip} data-tone={questionTone(question)} data-grade={gradeBand(isScored(question) ? question.rate : null)}>{ratePercent(question)}</span>
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
