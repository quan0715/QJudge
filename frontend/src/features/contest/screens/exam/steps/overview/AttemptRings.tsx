import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { AttemptCounts } from "./overviewModel";
import styles from "./OverviewStep.module.scss";

const RADIUS = 20;
const STROKE = 3;
const DASH = "—";

type Part = { key: string; value: number };

/** Thin arcs with round ends, laid end to end around one ring; the track shows through the gaps. */
function Donut({ parts, total, center }: { parts: Part[]; total: number; center: string }) {
  const circumference = 2 * Math.PI * RADIUS;
  let offset = 0;
  return (
    <svg viewBox="0 0 48 48" className={styles.ringChart} aria-hidden="true">
      <g transform="rotate(-90 24 24)">
        <circle cx="24" cy="24" r={RADIUS} className={styles.ringTrack} />
        {total > 0 && parts.map((part) => {
          const length = (part.value / total) * circumference;
          const start = offset;
          offset += length;
          if (part.value <= 0) return null;
          // Round caps add half the stroke at each end, so the arc is drawn that much shorter.
          const drawn = Math.max(0.01, length - STROKE * 1.4);
          return <circle key={part.key} cx="24" cy="24" r={RADIUS} data-ring={part.key} className={styles.ringArc}
            strokeDasharray={drawn + " " + circumference} strokeDashoffset={-(start + STROKE * 0.7)} />;
        })}
      </g>
      <text x="24" y="24" className={styles.ringCenter}>{center}</text>
    </svg>
  );
}

function Legend({ rows }: { rows: { key: string; label: string; value: ReactNode }[] }) {
  return (
    <dl className={styles.ringLegend}>
      {rows.map((row) => <div key={row.key}><i data-ring={row.key} /><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
  );
}

export function AttemptRing({ attempts }: { attempts: AttemptCounts }) {
  const { t } = useTranslation("contest");
  const total = attempts.submitted + attempts.active + attempts.notStarted;
  return (
    <div className={styles.rings}>
      <Donut total={total} center={attempts.submitted + "/" + total}
        parts={[{ key: "submitted", value: attempts.submitted }, { key: "active", value: attempts.active }]} />
      <Legend rows={[
        { key: "submitted", label: t("examWorkspace.overview.submitted"), value: attempts.submitted },
        { key: "active", label: t("examWorkspace.overview.active"), value: attempts.active },
        { key: "none", label: t("examWorkspace.overview.notStarted"), value: attempts.notStarted },
      ]} />
    </div>
  );
}

/** Empty, with a dash in the middle, until answers can be graded. */
export function GradingRing({ grading }: { grading: { graded: number; pending: number } | null }) {
  const { t } = useTranslation("contest");
  const answers = grading ? grading.graded + grading.pending : 0;
  const rawPercent = grading && answers > 0 ? Math.round((grading.graded / answers) * 100) : null;
  const center =
    rawPercent !== null && grading
      ? (grading.pending > 0 ? Math.min(99, rawPercent) : rawPercent) + "%"
      : DASH;
  return (
    <div className={styles.rings}>
      <Donut total={answers} center={center} parts={grading ? [{ key: "graded", value: grading.graded }] : []} />
      {grading && (
        <Legend rows={[
          { key: "graded", label: t("examWorkspace.overview.gradedShort", "已批"), value: grading.graded + " / " + answers },
          { key: "none", label: t("examWorkspace.overview.ungradedShort", "待批"), value: grading.pending },
        ]} />
      )}
    </div>
  );
}
