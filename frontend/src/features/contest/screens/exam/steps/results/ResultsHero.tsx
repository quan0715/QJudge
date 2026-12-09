import type { ReactNode } from "react";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./ResultsHero.module.scss";

type Stat = { label: string; value: string; unit?: string };

type ResultsHeroProps = {
  kicker: string;
  chip?: string;
  value: number | null;
  suffix: string;
  /** Student scores are written in ink; question rates are not. */
  ink: boolean;
  stats: Stat[];
  loading: boolean;
  chart: ReactNode;
  chartTitle: string;
  legend: { tone: "ramp" | "attention"; label: string }[];
};

function Figure({ value, suffix, ink }: Pick<ResultsHeroProps, "value" | "suffix" | "ink">) {
  if (value === null || !Number.isFinite(value)) return <p className={styles.figure}><span>—</span></p>;
  const [whole, fraction] = formatScoreCompact(value).split(".");
  return (
    <p className={styles.figure}>
      <span data-ink={ink || undefined} className={styles.number}>
        <span>{whole}</span>
        {fraction && <span className={styles.fraction}>.{fraction}</span>}
      </span>
      <span className={styles.suffix}>{suffix}</span>
    </p>
  );
}

/** The results lead: one large figure with four supporting numbers, and the distribution beside it. */
export function ResultsHero({ kicker, chip, value, suffix, ink, stats, loading, chart, chartTitle, legend }: ResultsHeroProps) {
  return (
    <section aria-label={kicker} aria-busy={loading || undefined} className={styles.hero}>
      <div className={styles.lead}>
        <p className={styles.kicker}>
          <span>{kicker}</span>
          {chip && !loading && <span className={styles.chip}>{chip}</span>}
        </p>
        {loading ? <SkeletonLine size="xl" width="60%" /> : <Figure value={value} suffix={suffix} ink={ink} />}
        <dl className={styles.stats}>
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{loading ? <SkeletonLine size="lg" width="50%" /> : <>{stat.value}{stat.unit && <small>{stat.unit}</small>}</>}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.plot}>
        <div className={styles.plotHead}>
          <h2>{chartTitle}</h2>
          <ul className={styles.legend}>
            {legend.map((item) => <li key={item.label} data-tone={item.tone}>{item.label}</li>)}
          </ul>
        </div>
        {loading ? <SkeletonBlock height={220} /> : chart}
      </div>
    </section>
  );
}
