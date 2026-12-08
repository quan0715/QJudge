import type { MouseEventHandler } from "react";
import { ToolbarSegment } from "./FlushToolbar";
import styles from "./LifecycleStep.module.scss";

type LifecycleStepProps = {
  state: "done" | "current" | "upcoming";
  index: number;
  label: string;
  meta?: string;
  to: string;
  onClick?: MouseEventHandler<HTMLElement>;
};

export function LifecycleStep({ state, index, label, meta, to, onClick }: LifecycleStepProps) {
  return (
    <ToolbarSegment selected={state === "current"} to={to} onClick={onClick} aria-label={meta ? `${label} ${meta}` : label}>
      <span aria-hidden="true" className={styles.marker} data-state={state}>
        {state === "done" ? "✓" : index}
      </span>
      <span className={state === "upcoming" ? styles.muted : undefined}>{label}</span>
      {meta && <span className={styles.meta}>{meta}</span>}
    </ToolbarSegment>
  );
}
