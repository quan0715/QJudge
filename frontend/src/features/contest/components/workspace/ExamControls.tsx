import { ArrowRight, DocumentExport } from "@carbon/icons-react";
import { Tooltip } from "@/shared/ui/kit";
import styles from "./StudentExamSidebar.module.scss";

export function ExamTimeRing({ hover, label, running, urgent, left }: {
  hover: string; label: string; running?: boolean; urgent?: boolean; left: number;
}) {
  return (
    <Tooltip side="left" label={hover}>
      <div className={styles.timerTarget} role="timer" tabIndex={0} aria-label={label}>
        <svg className={styles.timerRing} width="24" height="24" viewBox="0 0 40 40"
          aria-hidden="true" data-running={running || undefined} data-urgent={urgent || undefined}>
          <circle cx="20" cy="20" r="18" fill="none" stroke="var(--qj-border-strong)" strokeWidth="2.5" />
          <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="2.5"
            transform="rotate(-90 20 20)" pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - left)} />
          <g className={styles.hourglass}>
            <path d="M13 10h14M13 30h14M15 10v4q0 3 5 6-5 3-5 6v4M25 10v4q0 3-5 6 5 3 5 6v4"
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path className={styles.upperSand} d="M16.8 14h6.4Q23 16 20 18Q17 16 16.8 14" fill="currentColor" />
            <path className={styles.lowerSand} d="M16.8 26h6.4Q23 24 20 22Q17 24 16.8 26" fill="currentColor" />
          </g>
        </svg>
      </div>
    </Tooltip>
  );
}

export function ExamAction({ variant, title, label, handIn, disabled, onClick }: {
  variant: "sidebar" | "bar" | "compact";
  title: string;
  label: string;
  handIn: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  if (variant === "compact") return (
    <Tooltip side="right" label={label + " · " + title}>
      <button type="button" className={styles.backIcon} aria-label={label} data-exam-tour="hand-in"
        disabled={disabled} onClick={onClick}>
        <DocumentExport size={18} aria-hidden="true" />
      </button>
    </Tooltip>
  );
  return (
    <button type="button" className={variant === "bar" ? styles.barAction : styles.action}
      data-exam-tour={handIn ? "hand-in" : undefined} disabled={disabled} onClick={onClick}>
      <span>{label}</span>
      {variant === "sidebar" && <ArrowRight size={16} aria-hidden="true" />}
    </button>
  );
}
