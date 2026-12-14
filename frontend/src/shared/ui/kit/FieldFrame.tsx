import type { ReactNode } from "react";
import type { FieldProps } from "./useField";
import styles from "./Field.module.scss";

type FieldFrameProps = FieldProps & { id: string; errorId: string; children: ReactNode };

export function FieldFrame({ id, label, hideLabel, error, errorId, className, children }: FieldFrameProps) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")}>
      <label htmlFor={id} className={hideLabel ? styles.hiddenLabel : styles.label}>{label}</label>
      {children}
      {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
