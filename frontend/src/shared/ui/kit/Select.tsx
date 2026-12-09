import { useId, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "@carbon/icons-react";
import { FieldFrame } from "./TextField";
import styles from "./Field.module.scss";

type SelectOption<T extends string> = { value: T; label: string };

type SelectProps<T extends string> = Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  label: string;
  hideLabel?: boolean;
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** A native select in the kit's field box: the platform picker stays, so it works on touch and with a keyboard. */
export function Select<T extends string>({
  label, hideLabel, options, value, onChange, id, className, ...props
}: SelectProps<T>) {
  const fallbackId = useId();
  const selectId = id ?? fallbackId;
  return (
    <FieldFrame id={selectId} label={label} hideLabel={hideLabel} errorId={`${selectId}-error`} className={className}>
      <span className={`${styles.box} ${styles.selectBox}`}>
        <select
          {...props}
          id={selectId}
          className={styles.select}
          value={value}
          onChange={(event) => onChange(event.target.value as T)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
      </span>
    </FieldFrame>
  );
}
