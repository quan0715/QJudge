import type { ComponentProps, ReactNode } from "react";
import { Button } from "./Button";
import { Tooltip } from "./Tooltip";
import styles from "./AppShellRail.module.scss";

type RailButtonProps = Pick<ComponentProps<"button">, "className" | "disabled" | "onMouseDown" | "aria-expanded" | "aria-haspopup"> & {
  label: string;
  tooltip?: string;
  icon: ReactNode;
  selected?: boolean;
  badge?: boolean;
  primary?: boolean;
  onClick: () => void;
};

export function AppShellRailButton({ label, tooltip, icon, selected, badge, primary, className, ...props }: RailButtonProps) {
  return (
    <Tooltip label={tooltip ?? label} side="left">
      <Button {...props} kind={primary ? "primary" : "ghost"} data-accent={primary || undefined}
        className={[styles.button, className].filter(Boolean).join(" ")} aria-label={label} aria-pressed={selected}>
        {icon}
        {badge && <span className={styles.badge} aria-hidden="true" />}
      </Button>
    </Tooltip>
  );
}

export function AppShellRailGroup(props: ComponentProps<"div">) {
  return <div role="group" {...props} className={styles.group} />;
}
