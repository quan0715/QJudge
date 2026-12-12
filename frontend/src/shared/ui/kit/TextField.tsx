import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, type Ref } from "react";
import styles from "./Field.module.scss";

type FieldFrameProps = {
  id: string;
  label: string;
  hideLabel?: boolean;
  error?: string;
  errorId: string;
  /** Sizes the whole field, e.g. as a flex item in a toolbar. */
  className?: string;
  children: ReactNode;
};

/** Label above the control and, when there is one, the error below it. */
export function FieldFrame({ id, label, hideLabel, error, errorId, className, children }: FieldFrameProps) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")}>
      <label htmlFor={id} className={hideLabel ? styles.hiddenLabel : styles.label}>{label}</label>
      {children}
      {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
    </div>
  );
}

type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  ref?: Ref<HTMLInputElement>;
  label: string;
  hideLabel?: boolean;
  error?: string;
  /** A leading mark inside the box, such as a search glass. */
  icon?: ReactNode;
};

export function TextInput({ label, hideLabel, error, icon, id, className, ...props }: TextInputProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const errorId = `${inputId}-error`;
  return (
    <FieldFrame id={inputId} label={label} hideLabel={hideLabel} error={error} errorId={errorId} className={className}>
      <span className={styles.box} data-invalid={error ? "true" : undefined}>
        {icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}
        <input
          {...props}
          id={inputId}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : props["aria-describedby"]}
        />
      </span>
    </FieldFrame>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** Reaches the box itself, for callers that work with its selection. */
  ref?: Ref<HTMLTextAreaElement>;
  label: string;
  hideLabel?: boolean;
  error?: string;
};

export function TextArea({ label, hideLabel, error, id, className, rows = 3, ...props }: TextAreaProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const errorId = `${inputId}-error`;
  return (
    <FieldFrame id={inputId} label={label} hideLabel={hideLabel} error={error} errorId={errorId} className={className}>
      <textarea
        {...props}
        id={inputId}
        rows={rows}
        className={`${styles.box} ${styles.textarea}`}
        data-invalid={error ? "true" : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : props["aria-describedby"]}
      />
    </FieldFrame>
  );
}
