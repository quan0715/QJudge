import type { ReactNode } from "react";
import { Button } from "./Button";
import styles from "./AppShellRail.module.scss";

interface RailButtonProps {
  label: string;
  icon: ReactNode;
  selected?: boolean;
  badge?: boolean;
  onClick: () => void;
}

export function AppShellRailButton({ label, icon, selected = false, badge, onClick }: RailButtonProps) {
  return (
    <Button kind="ghost" className={styles.button} aria-label={label}
      title={label} aria-pressed={selected} onClick={onClick}>
      {icon}
      {badge && <span className={styles.badge} aria-hidden="true" />}
    </Button>
  );
}
