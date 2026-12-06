import { useTranslation } from "react-i18next";
import { formatScore } from "@/shared/utils/scoreFormat";
import { formatBandLabel } from "./resultsModel";
import styles from "./ScoreBands.module.scss";

type Props = { bands: { rangeLabel: string; count: number }[]; average: number | null; maxTotal: number };

/** One labelled bar per score band, top scores first, with a dashed line where the average falls. */
export function ScoreBands({ bands, average, maxTotal }: Props) {
  const { t } = useTranslation("contest");
  const peak = Math.max(1, ...bands.map((band) => band.count));
  const rows = [...bands].reverse();
  const share = average !== null && maxTotal > 0 ? Math.min(1, Math.max(0, average / maxTotal)) : null;
  return (
    <div className={styles.chart}>
      <ul className={styles.rows}>
        {rows.map((band) => (
          <li key={band.rangeLabel} data-band className={styles.row} data-empty={band.count === 0 || undefined}>
            <span className={styles.range}>{formatBandLabel(band.rangeLabel)}</span>
            <span className={styles.track}><i data-bar style={{ width: (band.count / peak) * 100 + "%" }} /></span>
            <span className={styles.count}>{t("examWorkspace.results.people", { count: band.count })}</span>
          </li>
        ))}
      </ul>
      {share !== null && rows.length > 0 && (
        <span data-average className={styles.average} style={{ top: (1 - share) * 100 + "%" }}>
          <span>{t("examWorkspace.results.averageMark", { average: formatScore(average!) })}</span>
        </span>
      )}
    </div>
  );
}
