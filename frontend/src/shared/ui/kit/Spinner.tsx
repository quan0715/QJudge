import { Spinner as UiSpinner } from "@popcornt/ui";
import styles from "./Feedback.module.scss";

export interface SpinnerProps {
  label: string;
  size?: "sm" | "lg";
  overlay?: boolean;
  hideLabel?: boolean;
  className?: string;
}

export function Spinner({
  label,
  size = "sm",
  overlay,
  hideLabel = size === "lg",
  className,
}: SpinnerProps) {
  return (
    <span
      role="status"
      className={[styles.spinner, className].filter(Boolean).join(" ")}
      data-spinner={size}
      data-overlay={overlay || undefined}
    >
      <UiSpinner size={size} aria-hidden="true" />
      <span className={hideLabel ? styles.visuallyHidden : undefined}>{label}</span>
    </span>
  );
}
