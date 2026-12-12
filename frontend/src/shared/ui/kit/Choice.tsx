import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./Choice.module.scss";

export function Choice({ children, type, variant, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  variant?: "row" | "outlined";
  type: "checkbox" | "radio"; children: ReactNode;
}) {
  return <label className={styles.choice} data-variant={variant}><input {...input} type={type} /><span>{children}</span></label>;
}
