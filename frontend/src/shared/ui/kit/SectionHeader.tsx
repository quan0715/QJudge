import type { ReactNode } from "react";
import styles from "./SectionHeader.module.scss";

export function SectionHeader({ children }: { children: ReactNode }) {
  return <h2 className={styles.heading}>{children}</h2>;
}
