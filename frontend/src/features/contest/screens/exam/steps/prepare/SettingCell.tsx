import type { ReactNode } from "react";
import { Switch } from "@/shared/ui/kit";
import styles from "./ExamSettings.module.scss";

type SettingCellProps = {
  label: string;
  wide?: boolean;
  focused: boolean;
  /** Anything in the cell taking focus or a click turns the preview to this setting. */
  onFocus(): void;
  /** An on/off setting flips from the cell itself. */
  toggle?: { checked: boolean; disabled?: boolean; onChange(checked: boolean): void };
  /** The setting's own controls, edited in place. */
  children?: ReactNode;
  /** Small controls, such as a short choice, sit on the label's line instead of below it. */
  inline?: boolean;
  /** The section's heading already names the setting. */
  hideLabel?: boolean;
};

/** One setting as a cell: its name, its switch, and its controls in place, so its value shows only once. */
export function SettingCell({ label, wide = false, focused, onFocus, toggle, children, inline = false, hideLabel = false }: SettingCellProps) {
  return (
    <div className={styles.cell} data-wide={wide || undefined} data-focused={focused || undefined} data-off={toggle?.disabled || undefined}
      onFocusCapture={onFocus} onClick={onFocus}>
      {!hideLabel && (
        <div className={styles.cellHead}>
          <span className={styles.cellLabel} aria-hidden={toggle || children ? true : undefined}>{label}</span>
          {toggle && (
            <span className={styles.cellSwitch}>
              <Switch label={label} checked={toggle.checked} disabled={toggle.disabled} onChange={toggle.onChange} />
            </span>
          )}
          {inline && children && <span className={styles.cellAside}>{children}</span>}
        </div>
      )}
      {!inline && children && <div className={styles.cellEditor} data-bare={hideLabel || undefined}>{children}</div>}
    </div>
  );
}
