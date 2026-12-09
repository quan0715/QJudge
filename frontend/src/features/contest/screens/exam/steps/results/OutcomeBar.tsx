import { useTranslation } from "react-i18next";
import { OUTCOMES, type Outcome } from "./resultsModel";
import styles from "./OutcomeBar.module.scss";

type AnswerStripProps = { outcomes: Outcome[]; labels: string[]; onCell?(index: number): void };

/** One square per question in paper order; on a paper exam each opens that answer for grading. */
export function AnswerStrip({ outcomes, labels, onCell }: AnswerStripProps) {
  return (
    <span className={styles.strip}>
      {outcomes.map((outcome, index) => onCell ? (
        <button key={index} type="button" data-outcome={outcome} aria-label={labels[index]} title={labels[index]}
          onClick={(event) => { event.stopPropagation(); onCell(index); }} />
      ) : (
        <i key={index} data-outcome={outcome} title={labels[index]} />
      ))}
    </span>
  );
}

export function OutcomeLegend() {
  const { t } = useTranslation("contest");
  return (
    <ul className={styles.legend}>
      {OUTCOMES.map((outcome) => <li key={outcome} data-outcome={outcome}>{t("examWorkspace.results.outcome." + outcome)}</li>)}
    </ul>
  );
}
