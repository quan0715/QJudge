import { RadioGroup as SharedRadioGroup } from "@popcornt/ui";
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

/** Keep the submitted value and the original answer type, including numeric zero. */
export function RadioGroup<T extends string | number>(props: RadioGroupProps<T>) {
  const { description, options, value, onChange, ...group } = props;
  const byValue = new Map(options.map((option) => [String(option.value), option.value] as const));

  // The shared group has string keys and no per-input id prop. Keep native
  // Choice inputs for external labels and groups that distinguish 0 from "0".
  if (byValue.size !== options.length || options.some((option) => option.id !== undefined)) {
    return <NativeRadioGroup {...props} />;
  }

  return (
    <SharedRadioGroup
      {...group}
      hint={description}
      value={value === null ? null : String(value)}
      options={options.map((option) => ({ ...option, value: String(option.value) }))}
      onChange={(key) => {
        const selected = byValue.get(key);
        if (selected !== undefined) onChange(selected);
      }}
    />
  );
}

/** Native radios keep label clicks, form submission, and arrow-key navigation together. */
function NativeRadioGroup<T extends string | number>({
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
          key={`${typeof option.value}:${option.value}`}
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
