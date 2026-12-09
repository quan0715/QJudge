import type { GradeBand, Outcome } from "./resultsModel";
import type { ReactNode } from "react";
import { ArrowRight } from "@carbon/icons-react";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./ResultsHero.module.scss";

/** A figure beside the lead that opens the view explaining it; `pressed` marks the view on screen. */
export type HeroKpi = { key: string; label: string; value: string; unit?: string; tone?: "warning"; pressed?: boolean; onSelect(): void };

type ResultsHeroProps = {
  kicker: string;
  chip?: string;
  value: number | null;
  suffix: string;
  kpis: HeroKpi[];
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

/** The results lead: one large figure, the figures that open each view under it, and the distribution beside it. */
export function ResultsHero({ kicker, chip, value, suffix, kpis, loading, chart, chartTitle, legend }: ResultsHeroProps) {
  return (
    <section aria-label={kicker} aria-busy={loading || undefined} className={styles.hero}>
      <div className={styles.lead}>
        <p className={styles.kicker}>
          <span>{kicker}</span>
          {chip && !loading && <span className={styles.chip}>{chip}</span>}
        </p>
        {loading ? <SkeletonLine size="xl" width="60%" /> : <Figure value={value} suffix={suffix} />}
        <div className={styles.kpis}>
          {kpis.map((kpi) => (
            <button key={kpi.key} type="button" className={styles.kpi} aria-pressed={kpi.pressed ?? false} data-tone={kpi.tone}
              onClick={kpi.onSelect} disabled={loading}>
              <span className={styles.kpiLabel}>{kpi.label}</span>
              {loading ? <SkeletonLine size="lg" width="50%" /> : (
                <span className={styles.kpiValue}>{kpi.value}{kpi.unit && <small>{kpi.unit}</small>}
                  <ArrowRight size={16} aria-hidden="true" className={styles.kpiArrow} /></span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.plot}>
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
