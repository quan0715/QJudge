import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Numeral } from "@/shared/ui/kit";
import { formatScore, formatScoreCompact } from "@/shared/utils/scoreFormat";
import { MeterRow } from "./MeterRow";
import { formatBandLabel, rateStep, summarizeTotals, type ResultsQuestion } from "./resultsModel";
import styles from "./ResultsSummary.module.scss";

const DASH = "—";

type ResultsSummaryProps = {
  kindLabel: string;
  name: string;
  schedule: string;
  published: boolean;
  average: number | null;
  median: number | null;
  maxTotal: number;
  totals: number[];
  participantCount: number;
  bands: { rangeLabel: string; count: number }[];
  questions: ResultsQuestion[];
  busy: boolean;
  error?: string;
  onTogglePublish(): void;
  onExport(): void;
  appeals?: { pending: number; href: string };
  onJump(questionId: string): void;
};

/** The left column of the results step: the whole exam at a glance and what the teacher can do with it. */
export function ResultsSummary(props: ResultsSummaryProps) {
  const { t } = useTranslation("contest");
  const { highest, passRate } = summarizeTotals(props.totals, props.maxTotal);
  const peak = Math.max(1, ...props.bands.map((band) => band.count));
  const figures = [
    [t("examWorkspace.results.median"), props.median === null ? DASH : formatScore(props.median)],
    [t("examWorkspace.results.highest"), highest === null ? DASH : formatScoreCompact(highest)],
    [t("examWorkspace.results.submitted"), props.totals.length + "/" + props.participantCount],
    [t("examWorkspace.results.passRate"), passRate === null ? DASH : Math.round(passRate * 100) + "%"],
  ];
  return (
    <aside className={styles.summary}>
      <div className={styles.block}>
        <div className={styles.eyebrow}>
          <span>{props.kindLabel}</span>
          <span className={styles.status} data-published={props.published}>
            {t(props.published ? "examWorkspace.results.statusPublished" : "examWorkspace.results.statusUnpublished")}
          </span>
        </div>
        <h1 className={styles.name}>{props.name}</h1>
        <p className={styles.schedule}>{props.schedule}</p>
      </div>

      <div className={styles.block}>
        <p className={styles.caption}>{t("examWorkspace.results.average")}</p>
        <div className={styles.average}>
          <Numeral value={props.average === null ? DASH : formatScore(props.average)} suffix={"/ " + formatScoreCompact(props.maxTotal)} />
        </div>
        <dl className={styles.figures}>
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className={styles.bands}>
          {props.bands.map((band) => (
            <MeterRow key={band.rangeLabel} testId="results-band" tone="strong" label={formatBandLabel(band.rangeLabel)}
              ratio={band.count / peak} value={t("examWorkspace.results.people", { count: band.count })} />
          ))}
        </div>
      </div>

      <div className={styles.block}>
        <div className={styles.actions}>
          <Button kind={props.published ? "secondary" : "primary"} disabled={props.busy} onClick={props.onTogglePublish}>
            {t(props.published ? "examWorkspace.results.retract" : "examWorkspace.results.release")}
          </Button>
          <Button disabled={props.busy} onClick={props.onExport}>{t("examWorkspace.results.export")}</Button>
        </div>
        {props.error && <p className={styles.error} role="alert">{props.error}</p>}
        {props.appeals && (
          <p className={styles.appeals}>
            <span>{t("examWorkspace.results.appealsWaiting", { count: props.appeals.pending })}</span>
            <Link to={props.appeals.href}>{t("examWorkspace.results.toGrading")}</Link>
          </p>
        )}
      </div>

      {props.questions.length > 0 && (
        <div className={styles.block}>
          <p className={styles.caption}>{t("examWorkspace.results.questions")}</p>
          <div className={styles.grid}>
            {props.questions.map((question) => (
              <button key={question.id} type="button" className={styles.cell} data-step={question.counted ? rateStep(question.rate) : 0}
                aria-label={question.label} onClick={() => props.onJump(question.id)}>
                {question.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
