import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Checkmark, ChevronDown } from "@carbon/icons-react";
import { ToolbarSegment } from "./FlushToolbar";
import { Tooltip } from "./Tooltip";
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
  /** A second, smaller line under the label, such as a role. */
  description?: string;
  triggerTestId?: string;
  leading?: ReactNode;
  /** Shows only this icon on a square trigger; `label` becomes its accessible name. */
  icon?: ReactNode;
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "end";
  /** Which side of the trigger the menu opens on. */
  side?: "top" | "right" | "bottom" | "left";
  disabled?: boolean;
  /** Extra class on the trigger, for switchers that sit outside a toolbar. */
  className?: string;
  rail?: boolean;
  items: SwitcherItem[];
  onSelect: (id: string) => void;
};

export function Switcher({ label, description, leading, icon, align = "start", side = "bottom", disabled, rail, className, items, onSelect, triggerTestId }: SwitcherProps) {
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
    <DropdownMenu.Root modal={false}>
      {icon ? (
        <Tooltip label={label} side={side}>
          <DropdownMenu.Trigger asChild>
            <ToolbarSegment square disabled={disabled} className={[styles.iconTrigger, rail && styles.rail, className].filter(Boolean).join(" ")} aria-label={label} data-testid={triggerTestId}>
              {icon}
            </ToolbarSegment>
          </DropdownMenu.Trigger>
        </Tooltip>
      ) : (
        <DropdownMenu.Trigger asChild>
          <ToolbarSegment disabled={disabled} className={[styles.trigger, className].filter(Boolean).join(" ")} aria-label={label} data-testid={triggerTestId}>
            {leading}
            {description ? (
              <span className={styles.text}>
                <span className={styles.label}>{label}</span>
                <span className={styles.description}>{description}</span>
              </span>
            ) : (
              <span className={styles.label}>{label}</span>
            )}
            <ChevronDown aria-hidden="true" size={16} className={styles.chevron} />
          </ToolbarSegment>
        </DropdownMenu.Trigger>
      )}
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} side={side} sideOffset={side === "bottom" ? 0 : 4} collisionPadding={8} className={styles.menu}>
          {choices.map(row)}
          {choices.length > 0 && actions.length > 0 && <DropdownMenu.Separator className={styles.separator} />}
          {actions.map(row)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
