import { TextInput } from "@/shared/ui/kit";
import styles from "./QuestionWorkbench.module.scss";

export interface QuestionTitleInputProps {
  label: string;
  value: string;
  onChange(value: string): void;
  onBlur?(): void;
  placeholder?: string;
  invalid?: boolean;
  error?: string;
}

/** The question's title, edited in place in the editor header. */
export function QuestionTitleInput({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  invalid,
  error,
}: QuestionTitleInputProps) {
  return (
    <TextInput
      hideLabel
      size="sm"
      className={styles.titleInput}
      label={label}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      title={invalid ? error : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
    />
  );
}
