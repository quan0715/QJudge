import type { ReactNode } from "react";
import styles from "./Numeral.module.scss";

type NumeralProps = {
  value: ReactNode;
  suffix?: ReactNode;
  size?: "sm" | "md" | "lg";
  ink?: boolean;
};

export function Numeral({ value, suffix, size = "lg", ink = false }: NumeralProps) {
  return (
    <span className={styles.numeral} data-size={size} data-ink={ink}>
      {value}
      {suffix != null && <span className={styles.suffix}>{suffix}</span>}
    </span>
  );
}
