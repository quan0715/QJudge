import { useTranslation } from "react-i18next";
import { ArrowRight } from "@popcornt/ui";
import { TextLink, type StatusTone } from "@/shared/ui/kit";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import type { ProctorOverview } from "./proctorModel";
import styles from "./ProctorDashboard.module.scss";

const RING = 120;
const RADIUS = 50;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** How far the room has got: handed in, still answering, not yet in. Its colours match the roster tabs below it. */
export function ProctorProgressDonut({ overview }: { overview: ProctorOverview }) {
  const { t } = useTranslation("contest");
  const parts = [
    // A locked student is still in the exam; the board does not count locks on their own for now.
    { key: "in_progress", count: overview.inProgress + overview.locked, tone: EXAM_STATUS.in_progress.tone },
    { key: "submitted", count: overview.submitted, tone: EXAM_STATUS.submitted.tone },
    { key: "not_started", count: overview.notStarted, tone: EXAM_STATUS.not_started.tone },
  ];
  return <ProgressRing title={t("examWorkspace.proctor.progressTitle")} total={overview.total}
    done={overview.submitted} caption={t("examWorkspace.proctor.filters.submitted")}
    parts={parts.map(part => ({ ...part, label: t(`examWorkspace.proctor.filters.${part.key}`) }))} />;
}

export function PatrolProgress({ confirmed, total, onOpen }: { confirmed: number; total: number; onOpen: () => void }) {
  const { t } = useTranslation("contest");
  return <ProgressRing title={t("patrol.mode")} total={total} done={confirmed} caption={t("patrol.done")}
    onOpen={onOpen} parts={[
      { key: "confirmed", label: t("patrol.done"), count: confirmed, tone: "success" },
      { key: "waiting", label: t("patrol.waiting"), count: total - confirmed, tone: "warning" },
    ]} />;
}

function ProgressRing({ title, total, done, caption, parts, onOpen }: {
  title: string;
  total: number;
  done: number;
  caption: string;
  parts: { key: string; label: string; count: number; tone: StatusTone }[];
  onOpen?: () => void;
}) {
  const arcs = [];
  let offset = 0;
  for (const part of parts) {
    if (part.count <= 0 || !total) continue;
    const dash = (part.count / total) * CIRCUMFERENCE;
    arcs.push({ ...part, dash, offset });
    offset += dash;
  }
  const share = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className={styles.chartCell}>
      <span className={styles.chartLabel}>
        {onOpen ? <TextLink onClick={onOpen} icon={<ArrowRight size={14} aria-hidden="true" />}>{title}</TextLink> : title}
      </span>
      <div className={styles.donutBody}>
        <div className={styles.donutRing}>
          <svg viewBox={`0 0 ${RING} ${RING}`} className={styles.donut} role="img" aria-label={title}>
            <circle cx={RING / 2} cy={RING / 2} r={RADIUS} className={styles.donutTrack} />
            {arcs.map(({ key, tone, dash, offset }) => (
                <circle key={key} cx={RING / 2} cy={RING / 2} r={RADIUS} className={styles.donutArc}
                  data-status-tone={tone} strokeDasharray={`${dash} ${CIRCUMFERENCE}`} strokeDashoffset={-offset}
                  transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
            ))}
          </svg>
          <div className={styles.donutFigure}>
            <span className={styles.donutValue}>{share}%</span>
            <span className={styles.donutCaption}>{caption}</span>
          </div>
        </div>
        <ul className={styles.legend} aria-label={title}>
          {parts.map((part) => (
            <li key={part.key} className={styles.legendItem}>
              <span className={styles.legendDot} data-status-tone={part.tone} aria-hidden="true" />
              <span className={styles.legendLabel}>{part.label}</span>
              <span className={styles.legendCount}>{part.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
