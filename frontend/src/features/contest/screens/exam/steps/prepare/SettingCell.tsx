import { useId, type ReactNode } from "react";
import { Switch } from "@/shared/ui/kit";
import styles from "./PrepareBlocks.module.scss";

type SettingCellProps = {
  label: string;
  /** What the setting does, in one line under its name. */
  description: string;
  wide?: boolean;
  /** An on/off setting flips from the cell itself. */
  toggle: { checked: boolean; disabled?: boolean; onChange(checked: boolean): void };
  /** Controls under the description, such as a short choice the setting opens. */
  children?: ReactNode;
};

/** One setting as a cell: its name and switch, what it does, and its controls in place. */
export function SettingCell({ label, description, wide = false, toggle, children }: SettingCellProps) {
  const descriptionId = useId();
  return (
    <div className={styles.cell} data-cell="" data-wide={wide || undefined} data-off={toggle.disabled || undefined}>
      <div className={styles.cellHead}>
        <span className={styles.cellLabel} aria-hidden="true">{label}</span>
        <Switch label={label} describedBy={descriptionId} checked={toggle.checked} disabled={toggle.disabled} onChange={toggle.onChange} />
      </div>
      <p id={descriptionId} className={styles.cellDescription}>{description}</p>
      {children && <div className={styles.cellEditor}>{children}</div>}
    </div>
  );
}
