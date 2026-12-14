import type { ComponentPropsWithRef, ReactNode } from "react";
import { FieldFrame } from "./FieldFrame";
import { useField, type FieldProps } from "./useField";
import styles from "./Field.module.scss";

export type TextInputProps = FieldProps & Omit<ComponentPropsWithRef<"input">, "size"> & {
  /** A leading mark inside the box, such as a search glass. */
  icon?: ReactNode;
};

export function TextInput({ icon, ...props }: TextInputProps) {
  const { frame, control, invalid } = useField(props);
  return (
    <FieldFrame {...frame}>
      <span className={styles.box} data-invalid={invalid}>
        {icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}
        <input {...control} className={styles.input} />
      </span>
    </FieldFrame>
  );
}

export type TextAreaProps = FieldProps & ComponentPropsWithRef<"textarea">;

export function TextArea({ rows = 3, ...props }: TextAreaProps) {
  const { frame, control, invalid } = useField(props);
  return (
    <FieldFrame {...frame}>
      <textarea {...control} rows={rows} className={`${styles.box} ${styles.textarea}`} data-invalid={invalid} />
    </FieldFrame>
  );
}
