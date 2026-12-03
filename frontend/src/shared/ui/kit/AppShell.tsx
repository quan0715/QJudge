import type { ReactNode } from "react";
import styles from "./AppShell.module.scss";

export function AppShell({ topBar, children }: { topBar: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.shell}>
      {topBar}
      <main className={styles.panel}>{children}</main>
    </div>
  );
}
