import type { ReactNode } from "react";
import { AppShellRailGroup, Tooltip } from "@/shared/ui/kit";
import styles from "./ExamRailActions.module.scss";

type Props = { label: string; title: string; children: ReactNode };

export function ExamRailActions({ label, title, children }: Props) {
  return (
    <AppShellRailGroup aria-label={label + " " + title}>
      <Tooltip label={title} side="left">
        <span className={styles.label} data-long={label.length > 3 || undefined}>{label}</span>
      </Tooltip>
      {children}
    </AppShellRailGroup>
  );
}
