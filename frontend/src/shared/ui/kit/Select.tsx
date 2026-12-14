import type { ComponentPropsWithRef } from "react";
import { ChevronDown } from "@carbon/icons-react";
import { FieldFrame } from "./FieldFrame";
import { useField, type FieldProps } from "./useField";
import styles from "./Field.module.scss";

type SelectOption<T extends string> = { value: T; label: string };

export type SelectProps<T extends string> = FieldProps & Omit<ComponentPropsWithRef<"select">, "value" | "onChange"> & {
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** A native select in the kit's field box: the platform picker stays, so it works on touch and with a keyboard. */
export function Select<T extends string>({
  options, value, onChange, ...props
}: SelectProps<T>) {
  const { frame, control, invalid } = useField(props);
  return (
    <FieldFrame {...frame}>
      <span className={`${styles.box} ${styles.selectBox}`} data-invalid={invalid}>
        <select
          {...control}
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
