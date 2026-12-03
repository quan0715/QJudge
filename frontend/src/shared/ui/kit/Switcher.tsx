import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ToolbarSegment } from "./FlushToolbar";
import styles from "./Switcher.module.scss";

type SwitcherProps = {
  label: string;
  triggerTestId?: string;
  leading?: ReactNode;
  items: { id: string; label: string; current?: boolean; testId?: string }[];
  onSelect: (id: string) => void;
};

export function Switcher({ label, leading, items, onSelect, triggerTestId }: SwitcherProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <ToolbarSegment className={styles.trigger} aria-label={label} data-testid={triggerTestId}>
          {leading}
          <span className={styles.label}>{label}</span>
          <span aria-hidden="true">⌄</span>
        </ToolbarSegment>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" collisionPadding={8} className={styles.menu}>
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.id}
              data-testid={item.testId}
              className={styles.item}
              aria-current={item.current || undefined}
              onSelect={() => onSelect(item.id)}
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
