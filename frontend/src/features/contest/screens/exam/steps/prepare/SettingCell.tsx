import type { ReactNode } from "react";
import { Switch } from "@/shared/ui/kit";
import styles from "./PrepareBlocks.module.scss";

type SettingCellProps = {
  label: string;
  wide?: boolean;
  /** An on/off setting flips from the cell itself. */
  toggle?: { checked: boolean; disabled?: boolean; onChange(checked: boolean): void };
  /** Small controls, such as a short choice, on the label's line. */
  aside?: ReactNode;
  /** Controls under the label. */
  children?: ReactNode;
};

/** One setting as a cell: its name, its switch, and its controls in place, so its value shows only once. */
export function SettingCell({ label, wide = false, toggle, aside, children }: SettingCellProps) {
  return (
    <div className={styles.cell} data-wide={wide || undefined} data-off={toggle?.disabled || undefined}>
      <div className={styles.cellHead}>
        <span className={styles.cellLabel} aria-hidden={toggle || aside ? true : undefined}>{label}</span>
        {toggle && <Switch label={label} checked={toggle.checked} disabled={toggle.disabled} onChange={toggle.onChange} />}
        {aside}
      </div>
      {children && <div className={styles.cellEditor}>{children}</div>}
    </div>
  );
}
