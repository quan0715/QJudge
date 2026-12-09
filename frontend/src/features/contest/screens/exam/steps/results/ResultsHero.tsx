import type { GradeBand, Outcome } from "./resultsModel";
import { Fragment, type ReactNode } from "react";
import type { CarbonIconType } from "@carbon/icons-react";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./ResultsHero.module.scss";

type Stat = { label: string; value: string; unit?: string };
/** One of the dashboards the page switches between; `pressed` marks the one on screen. */
export type HeroView = { key: string; label: string; icon: CarbonIconType; pressed: boolean; onSelect(): void };

type ResultsHeroProps = {
  kicker: string;
  /** Names the group of dashboard names above the lead. */
  viewsLabel: string;
  views: HeroView[];
  value: number | null;
  suffix: string;
  stats: Stat[];
  loading: boolean;
  chart: ReactNode;
  chartTitle: string;
  legend: { grade?: GradeBand; outcome?: Outcome; label: string; count?: string }[];
};

function Figure({ value, suffix }: Pick<ResultsHeroProps, "value" | "suffix">) {
  if (value === null || !Number.isFinite(value)) return <p className={styles.figure}><span>—</span></p>;
  const [whole, fraction] = formatScoreCompact(value).split(".");
  return (
    <p className={styles.figure}>
      <span className={styles.number}>
        <span>{whole}</span>
        {fraction && <span className={styles.fraction}>.{fraction}</span>}
      </span>
      <span className={styles.suffix}>{suffix}</span>
    </p>
  );
}

/**
 * The results lead: the dashboard names as a slash-separated switch, one large figure, small figures under it, and the chart
 * beside it. The chart side is keyed by the dashboard on screen, so switching plays its entrance again.
 */
export function ResultsHero({ kicker, viewsLabel, views, value, suffix, stats, loading, chart, chartTitle, legend }: ResultsHeroProps) {
  return (
    <section aria-label={kicker} aria-busy={loading || undefined} className={styles.hero}>
      <div className={styles.lead}>
        <div role="group" aria-label={viewsLabel} className={styles.views}>
          {views.map((view, index) => (
            <Fragment key={view.key}>
              {index > 0 && <span className={styles.slash} aria-hidden="true">/</span>}
              <button type="button" className={styles.view} aria-pressed={view.pressed} onClick={view.onSelect}>
                {view.pressed && <view.icon size={20} aria-hidden="true" className={styles.viewIcon} />}
                {view.label}
              </button>
            </Fragment>
          ))}
        </div>
        <p className={styles.kicker}>{kicker}</p>
        {loading ? <SkeletonLine size="xl" width="60%" /> : <Figure value={value} suffix={suffix} />}
        <dl className={styles.stats}>
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{loading ? <SkeletonLine size="lg" width="50%" /> : <>{stat.value}{stat.unit && <small>{stat.unit}</small>}</>}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={[styles.plot, styles.enter].join(" ")} key={views.find((view) => view.pressed)?.key}>
        <div className={styles.plotHead}>
          <h2>{chartTitle}</h2>
          <ul className={styles.legend}>
            {legend.map((item) => <li key={item.label} data-grade={item.grade} data-outcome={item.outcome}>{item.label}{item.count && <small>{item.count}</small>}</li>)}
          </ul>
        </div>
        {loading ? <SkeletonBlock height={220} /> : chart}
      </div>
    </section>
  );
}
