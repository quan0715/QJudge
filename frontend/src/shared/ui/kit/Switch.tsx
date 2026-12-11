import styles from "./Switch.module.scss";

type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  labelledBy?: string;
  /** The id of text that says what the switch does. */
  describedBy?: string;
  id?: string;
  testId?: string;
};

export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
  labelledBy,
  describedBy,
  id,
  testId,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-testid={testId}
      disabled={disabled}
      className={styles.track}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.thumb} aria-hidden="true" />
    </button>
  );
}
