import { useId, type ReactNode } from "react";
import { Switch } from "@/shared/ui/kit";
import styles from "./ExamSettings.module.scss";

type SettingCellProps = {
  label: string;
  value: ReactNode;
  /** The setting is off or empty: its value reads muted. */
  off?: boolean;
  wide?: boolean;
  focused: boolean;
  onFocus(): void;
  /** An on/off setting flips from the cell itself. */
  toggle?: { checked: boolean; disabled?: boolean; onChange(checked: boolean): void };
  /** The setting's own controls, shown while the cell is focused. */
  children?: ReactNode;
};

/** One setting as a cell: its name and current value; focusing it opens its controls in place. */
export function SettingCell({ label, value, off = false, wide = false, focused, onFocus, toggle, children }: SettingCellProps) {
  const editorId = useId();
  return (
    <div className={styles.cell} data-wide={wide || undefined} data-focused={focused || undefined} data-off={toggle?.disabled || undefined}>
      <button type="button" data-navigation="" className={styles.cellMain} aria-expanded={focused}
        aria-controls={children ? editorId : undefined} onClick={onFocus}>
        <span className={styles.cellLabel}>{label}</span>
        <span className={styles.cellValue} data-off={off || undefined}>{value}</span>
      </button>
      {toggle && (
        <span className={styles.cellSwitch}>
          <Switch label={label} checked={toggle.checked} disabled={toggle.disabled} onChange={toggle.onChange} />
        </span>
      )}
      {focused && children && <div id={editorId} className={styles.cellEditor}>{children}</div>}
    </div>
  );
}
