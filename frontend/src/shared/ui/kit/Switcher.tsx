import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ToolbarSegment } from "./FlushToolbar";
import styles from "./Switcher.module.scss";

type SwitcherProps = {
  label: string;
  leading?: ReactNode;
  items: { id: string; label: string; current?: boolean }[];
  onSelect: (id: string) => void;
};

export function Switcher({ label, leading, items, onSelect }: SwitcherProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <ToolbarSegment aria-label={label}>
          {leading}
          {label}
          <span aria-hidden="true">⌄</span>
        </ToolbarSegment>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" collisionPadding={8} className={styles.menu}>
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.id}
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
