import type { ReactNode } from "react";
import styles from "./SectionHeader.module.scss";

type SectionHeaderProps = {
  children: ReactNode;
  count?: number;
  accent?: "live" | "default";
  className?: string;
};

export function SectionHeader({ children, count, accent = "default", className }: SectionHeaderProps) {
  return (
    <div className={className ? `${styles.row} ${className}` : styles.row}>
      {accent === "live" && <span className={styles.dot} aria-hidden="true" />}
      <h2 className={styles.heading}>{children}</h2>
      {count != null && <span className={styles.count}>{count}</span>}
    </div>
  );
}
