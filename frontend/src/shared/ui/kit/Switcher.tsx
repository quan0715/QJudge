import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Checkmark, ChevronDown } from "@carbon/icons-react";
import { ToolbarSegment } from "./FlushToolbar";
import styles from "./Switcher.module.scss";

type SwitcherItem = {
  id: string;
  label: string;
  current?: boolean;
  testId?: string;
  /** Mark or icon shown before the label. */
  leading?: ReactNode;
  /** A command such as "create", listed after the choices behind a rule. */
  action?: boolean;
};

type SwitcherProps = {
  label: string;
  triggerTestId?: string;
  leading?: ReactNode;
  /** Shows only this icon on a square trigger; `label` becomes its accessible name. */
  icon?: ReactNode;
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "end";
  disabled?: boolean;
  items: SwitcherItem[];
  onSelect: (id: string) => void;
};

export function Switcher({ label, leading, icon, align = "start", disabled, items, onSelect, triggerTestId }: SwitcherProps) {
  const choices = items.filter((item) => !item.action);
  const actions = items.filter((item) => item.action);
  const row = (item: SwitcherItem) => (
    <DropdownMenu.Item
      key={item.id}
      data-testid={item.testId}
      className={styles.item}
      data-action={item.action || undefined}
      aria-current={item.current || undefined}
      onSelect={() => onSelect(item.id)}
    >
      {item.leading && <span aria-hidden="true" className={styles.leading}>{item.leading}</span>}
      <span className={styles.itemLabel}>{item.label}</span>
      {item.current && <Checkmark aria-hidden="true" size={16} className={styles.check} />}
    </DropdownMenu.Item>
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        {icon ? (
          <ToolbarSegment square disabled={disabled} className={styles.iconTrigger} aria-label={label} title={label} data-testid={triggerTestId}>
            {icon}
          </ToolbarSegment>
        ) : (
          <ToolbarSegment disabled={disabled} className={styles.trigger} aria-label={label} data-testid={triggerTestId}>
            {leading}
            <span className={styles.label}>{label}</span>
            <ChevronDown aria-hidden="true" size={16} className={styles.chevron} />
          </ToolbarSegment>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={0} collisionPadding={8} className={styles.menu}>
          {choices.map(row)}
          {choices.length > 0 && actions.length > 0 && <DropdownMenu.Separator className={styles.separator} />}
          {actions.map(row)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
