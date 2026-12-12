import type { InputHTMLAttributes, ReactNode } from "react";
import styles from "./Choice.module.scss";

export function Choice({ children, type, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  type: "checkbox" | "radio"; children: ReactNode;
}) {
  return <label className={styles.choice}><input {...input} type={type} /><span>{children}</span></label>;
}
