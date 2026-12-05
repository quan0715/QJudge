import type { ReactNode } from "react";
import styles from "./MeterRow.module.scss";

type MeterRowProps = {
  label: ReactNode;
  value: ReactNode;
  /** Bar length, 0–1. */
  ratio: number;
  tone?: "strong" | "muted" | "warning" | "danger";
  correct?: boolean;
  pending?: boolean;
  /** Wider label column for answer text. */
  wide?: boolean;
  testId?: string;
};

/** One line of a horizontal distribution: label, a thin bar, and its value. */
export function MeterRow({ label, value, ratio, tone = "muted", correct, pending, wide, testId }: MeterRowProps) {
  const width = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className={styles.row} data-wide={wide || undefined} data-correct={correct || undefined} data-testid={testId}>
      <span className={styles.label}>{label}</span>
      <span className={styles.track} aria-hidden="true">
        <i className={styles.fill} data-tone={tone} data-pending={pending || undefined} style={{ width: width + "%" }} />
      </span>
      <span className={styles.value}>{value}</span>
    </div>
  );
}
