import type { ReactNode } from "react";
import styles from "./Tag.module.scss";

type TagProps = {
  tone?: "neutral" | "success" | "warning" | "danger" | "accent";
  children: ReactNode;
};

export function Tag({ tone = "neutral", children }: TagProps) {
  return <span className={styles.tag} data-tone={tone}>{children}</span>;
}
