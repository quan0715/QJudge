import { Children, type ReactNode } from "react";
import { SettingRow, Switch } from "@/shared/ui/kit";
import styles from "./PrepareBlocks.module.scss";

type SettingCellProps = {
  label: string;
  /** What the setting does, in one line under its name. */
  description?: string;
  wide?: boolean;
  /** An on/off setting flips from the cell itself. */
  toggle: { checked: boolean; disabled?: boolean; onChange(checked: boolean): void };
  /** Controls under the description, such as a short choice the setting opens. */
  children?: ReactNode;
};

/** One setting as a cell: its name and switch, what it does, and its controls in place. */
export function SettingCell({ label, description, wide = false, toggle, children }: SettingCellProps) {
  return (
    <SettingRow
      label={label}
      description={description}
      className={styles.cell}
      data-cell=""
      data-wide={wide || undefined}
      control={<Switch {...toggle} />}
    >
      {Children.toArray(children).length ? children : undefined}
    </SettingRow>
  );
}
