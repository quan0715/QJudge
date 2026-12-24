import type { GradeBand, Outcome } from "./resultsModel";
import { Fragment, type ComponentType, type CSSProperties, type ReactNode } from "react";
import type { UiIconProps } from "@popcornt/ui";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./ResultsHero.module.scss";

type Stat = { label: string; value: string; unit?: string };
/** One of the dashboards the page switches between; `pressed` marks the one on screen. */
export type HeroView = { key: string; label: string; icon: ComponentType<Pick<UiIconProps, "size" | "aria-hidden" | "className">>; pressed: boolean; onSelect(): void };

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
  chartTitle: ReactNode;
  legend: { grade?: GradeBand; outcome?: Outcome; mark?: "average"; label: string; count?: string }[];
  /** Why the figure is still empty, or that it will change: shown under it in place of nothing. */
  note?: string;
  /** Set only once the teacher switches dashboards: the side the new one slides in from. */
  slide?: "forward" | "back";
};

const REEL = [..."01234567890123456789"];

/** One digit on a reel of 0–9 twice over: it spins while the scores load, then rolls on to its digit. */
function Reel({ digit, index }: { digit?: string; index: number }) {
  return (
    <span className={styles.reel} data-reel={digit} style={{ "--digit": Number(digit ?? 0), "--index": index } as CSSProperties}>
      <span className={styles.strip}>{REEL.map((face, at) => <span key={at}>{face}</span>)}</span>
    </span>
  );
}

/** Digits become reels, numbered left to right so they settle one after another; anything else stays as it is. */
function reels(text: string, from: number) {
  return [...text].map((char, at) => (/\d/.test(char) ? <Reel key={at} digit={char} index={from + at} /> : <span key={at}>{char}</span>));
}

function Figure({ value, suffix, loading }: Pick<ResultsHeroProps, "value" | "suffix" | "loading">) {
  if (loading) {
    return (
      <p className={styles.figure} data-rolling>
        <span className={styles.number} aria-hidden="true">
          <span><Reel index={0} /><Reel index={1} /></span>
          <span className={styles.fraction}>.<Reel index={2} /><Reel index={3} /></span>
        </span>
        <span className={styles.suffix}>{suffix}</span>
      </p>
    );
  }
  // An empty figure keeps its scale, so the teacher sees what it will be out of.
  if (value === null || !Number.isFinite(value)) return <p className={styles.figure}><span>—</span>{suffix && <span className={styles.suffix}>{suffix}</span>}</p>;
  const text = formatScoreCompact(value);
  const [whole, fraction] = text.split(".");
  return (
    <p className={styles.figure}>
      <span className={styles.srOnly}>{text}</span>
      <span className={styles.number} aria-hidden="true">
        <span>{reels(whole, 0)}</span>
        {fraction && <span className={styles.fraction}>.{reels(fraction, whole.length)}</span>}
      </span>
      <span className={styles.suffix}>{suffix}</span>
    </p>
  );
}

/** Ghost columns in the chart's frame, rising toward the middle the way a class usually does. */
const GHOST = [6, 10, 8, 16, 22, 30, 26, 40, 48, 58, 52, 64, 56, 46, 38, 30, 22, 14, 10, 6];

function ChartSkeleton() {
  return (
    <div className={styles.chartSkeleton} data-chart-skeleton aria-hidden="true">
      {GHOST.map((height, index) => <SkeletonBlock key={index} height={`${height}%`} />)}
    </div>
  );
}

/**
 * The results lead: the dashboard names as a slash-separated switch, one large figure, small figures under it, and the chart
 * beside it. The chart side is keyed by the dashboard on screen, so switching plays its entrance again.
 */
export function ResultsHero({ kicker, viewsLabel, views, value, suffix, stats, loading, chart, chartTitle, legend, note, slide }: ResultsHeroProps) {
  return (
    <section aria-label={kicker} aria-busy={loading || undefined} className={styles.hero}>
      <div className={styles.lead}>
        <div role="group" aria-label={viewsLabel} className={styles.views} data-switched={slide ? true : undefined}>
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
        {/* Keyed by the dashboard so every switch rolls the digits into place again. */}
        <Figure key={views.find((view) => view.pressed)?.key} value={value} suffix={suffix} loading={loading} />
        {note && !loading && <p className={styles.note}>{note}</p>}
        <dl className={styles.stats}>
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              {/* While loading, a hidden digit keeps the line as tall as the figure it stands for. */}
              <dd>{loading ? <span className={styles.statHold}>0<SkeletonLine size="lg" width="50%" /></span>
                : <>{stat.value}{stat.unit && <small>{stat.unit}</small>}</>}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={[styles.plot, styles.slide].join(" ")} key={views.find((view) => view.pressed)?.key}
        data-slide={slide}>
        <div className={styles.plotHead}>
          <h2>{chartTitle}</h2>
          <ul className={styles.legend}>
            {/* Each count keeps its place while loading and fades in after, one band after another. */}
            {legend.map((item, index) => (
              <li key={item.label} data-grade={item.grade} data-outcome={item.outcome} data-mark={item.mark}>
                {item.label}
                {loading && item.count !== undefined
                  ? <span className={styles.countHold} data-count-hold><SkeletonLine size="xs" width={28} /></span>
                  : item.count && <small style={{ "--index": index } as CSSProperties}>{item.count}</small>}
              </li>
            ))}
          </ul>
        </div>
        {loading ? <ChartSkeleton /> : chart}
      </div>
    </section>
  );
}
