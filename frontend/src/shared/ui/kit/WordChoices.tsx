import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { SelectionIndicator } from "./SelectionIndicator";
import styles from "./WordChoices.module.scss";

export type WordChoicesProps<T extends string | number> = Omit<ComponentPropsWithRef<"div">, "onChange" | "children"> & {
  label: string;
  options: readonly { value: T; label: ReactNode; ariaLabel?: string }[];
  value: T | null;
  disabled?: boolean;
  variant?: "underline" | "segmented";
  onChange(value: T): void;
};

/** Short, mutually exclusive choices. Picking the current value does nothing. */
export function WordChoices<T extends string | number>({
  label, options, value, disabled, variant = "underline", onChange, className, ...props
}: WordChoicesProps<T>) {
  const indicator = useId();
  return (
    <div {...props} role="group" data-variant={variant} aria-label={label} className={[styles.group, className].filter(Boolean).join(" ")}>
      {options.map((option) => (
        <button
          key={`${typeof option.value}:${option.value}`}
          type="button"
          className={styles.choice}
          disabled={disabled}
          aria-label={option.ariaLabel}
          title={option.ariaLabel}
          aria-pressed={option.value === value}
          onClick={() => { if (option.value !== value) onChange(option.value); }}
        >
          {variant === "segmented" && option.value === value && (
            <SelectionIndicator id={indicator} className={styles.active} spring />
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
