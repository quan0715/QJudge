import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import styles from "./ScoreHistogram.module.scss";

type Props = { bands: { rangeLabel: string; count: number }[]; average: number | null; maxTotal: number };

/** Thin columns per score band with a dashed line at the average; the figures beside it carry the numbers. */
export function ScoreHistogram({ bands, average, maxTotal }: Props) {
  const peak = Math.max(1, ...bands.map((band) => band.count));
  return (
    <>
      <div className={styles.histogram} aria-hidden="true">
        {bands.map((band) => (
          <span key={band.rangeLabel} data-band className={styles.band}><i style={{ height: (band.count / peak) * 100 + "%" }} /></span>
        ))}
        {average !== null && maxTotal > 0 && <span className={styles.averageMark} style={{ left: Math.min(1, average / maxTotal) * 100 + "%" }} />}
      </div>
      {bands.length > 0 && (
        <div className={styles.axis} aria-hidden="true"><span>0</span><span>{formatScoreCompact(maxTotal)}</span></div>
      )}
    </>
  );
}
