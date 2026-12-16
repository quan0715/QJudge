import { useId, type ReactNode } from "react";
import { Choice } from "./Choice";
import styles from "./RadioGroup.module.scss";

export interface RadioGroupProps<T extends string | number> {
  name: string;
  label: string;
  hideLabel?: boolean;
  description?: string;
  disabled?: boolean;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly { id?: string; value: T; label: ReactNode; disabled?: boolean }[];
}

/** Native radios keep label clicks, form submission, and arrow-key navigation together. */
export function RadioGroup<T extends string | number>({
  name,
  label,
  hideLabel,
  description,
  disabled,
  value,
  onChange,
  options,
}: RadioGroupProps<T>) {
  const hintId = useId();
  return (
    <fieldset
      className={styles.group}
      disabled={disabled}
      aria-label={hideLabel ? label : undefined}
      aria-describedby={description ? hintId : undefined}
    >
      {!hideLabel && <legend>{label}</legend>}
      {description && <p id={hintId}>{description}</p>}
      {options.map((option) => (
        <Choice
          type="radio"
          key={option.value}
          id={option.id}
          name={name}
          value={option.value}
          checked={value === option.value}
          disabled={option.disabled}
          onChange={() => onChange(option.value)}
        >
          {option.label}
        </Choice>
      ))}
    </fieldset>
  );
}
