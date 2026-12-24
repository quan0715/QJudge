import { DocumentExport } from "@/shared/ui/kit/StudentIcons";
import { ArrowRight } from "@popcornt/ui";
import { Button, Tooltip } from "@/shared/ui/kit";
import styles from "./StudentExamSidebar.module.scss";

export function ExamTimeRing({ hover, label, running, urgent, left }: {
  hover: string; label: string; running?: boolean; urgent?: boolean; left: number;
}) {
  return (
    <Tooltip side="right" label={hover}>
      <div className={styles.timerTarget} role="timer" tabIndex={0} aria-label={label}>
        <svg className={styles.timerRing} width="24" height="24" viewBox="0 0 40 40"
          aria-hidden="true" data-running={running || undefined} data-urgent={urgent || undefined}>
          <circle cx="20" cy="20" r="18" fill="none" className={styles.timerTrack} strokeWidth="2.5" />
          <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
            transform="rotate(-90 20 20)" pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - left)} />
        </svg>
      </div>
    </Tooltip>
  );
}

export function ExamAction({ variant, label, handIn, disabled, onClick }: {
  variant: "sidebar" | "bar" | "rail";
  label: string;
  handIn: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  if (variant === "rail" && handIn) {
    return (
      <Tooltip side="left" label={label}>
        <Button kind="ghost" className={styles.handIn} data-exam-tour="hand-in"
          aria-label={label} disabled={disabled} onClick={onClick}>
          <DocumentExport size={20} aria-hidden="true" />
        </Button>
      </Tooltip>
    );
  }
  const className = variant === "bar" ? styles.barAction : styles.action;
  return (
    <button type="button" className={className}
      data-exam-tour={handIn ? "hand-in" : undefined} disabled={disabled} onClick={onClick}>
      <span>{label}</span>
      {variant === "sidebar" && <ArrowRight size={16} aria-hidden="true" />}
    </button>
  );
}
