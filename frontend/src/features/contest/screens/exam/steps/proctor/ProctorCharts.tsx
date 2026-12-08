import { useTranslation } from "react-i18next";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import type { ProctorOverview } from "./proctorModel";
import styles from "./ProctorDashboard.module.scss";

const RING = 120;
const RADIUS = 50;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** How far the room has got: handed in, still answering, not yet in. Its colours match the roster tabs below it. */
export function ProctorProgressDonut({ overview }: { overview: ProctorOverview }) {
  const { t } = useTranslation("contest");
  const total = Math.max(1, overview.total);
  const parts = [
    // A locked student is still in the exam; the board does not count locks on their own for now.
    { key: "in_progress", count: overview.inProgress + overview.locked, tone: EXAM_STATUS.in_progress.tone },
    { key: "submitted", count: overview.submitted, tone: EXAM_STATUS.submitted.tone },
    { key: "not_started", count: overview.notStarted, tone: EXAM_STATUS.not_started.tone },
  ];
  let offset = 0;
  const share = Math.round((overview.submitted / total) * 100);
  return (
    <div className={styles.chartCell}>
      <span className={styles.chartLabel}>{t("examWorkspace.proctor.progressTitle")}</span>
      <div className={styles.donutBody}>
        <div className={styles.donutRing}>
          <svg viewBox={`0 0 ${RING} ${RING}`} className={styles.donut} role="img" aria-label={t("examWorkspace.proctor.progressTitle")}>
            <circle cx={RING / 2} cy={RING / 2} r={RADIUS} className={styles.donutTrack} />
            {parts.filter((part) => part.count > 0).map((part) => {
              const dash = (part.count / total) * CIRCUMFERENCE;
              const arc = (
                <circle key={part.key} cx={RING / 2} cy={RING / 2} r={RADIUS} className={styles.donutArc}
                  data-status-tone={part.tone} strokeDasharray={`${dash} ${CIRCUMFERENCE}`} strokeDashoffset={-offset}
                  transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
              );
              offset += dash;
              return arc;
            })}
          </svg>
          <div className={styles.donutFigure}>
            <span className={styles.donutValue}>{share}%</span>
            <span className={styles.donutCaption}>{t("examWorkspace.proctor.filters.submitted")}</span>
          </div>
        </div>
        <ul className={styles.legend} aria-label={t("examWorkspace.proctor.progressTitle")}>
          {parts.map((part) => (
            <li key={part.key} className={styles.legendItem}>
              <span className={styles.legendDot} data-status-tone={part.tone} aria-hidden="true" />
              <span className={styles.legendLabel}>{t(`examWorkspace.proctor.filters.${part.key}`)}</span>
              <span className={styles.legendCount}>{part.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
