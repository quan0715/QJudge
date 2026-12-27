import { type ReactNode, useState } from "react";
import { Button, IconButton, Popover, SettingsAdjust as Filter } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import styles from "./FilterPopover.module.scss";

type PopoverAlign =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

interface FilterPopoverProps {
  /** Whether any filter is active (shows blue dot on trigger) */
  hasActiveFilters: boolean;
  /** Accessibility label for the trigger button */
  triggerLabel?: string;
  /** Called when user clicks Reset */
  onReset: () => void;
  /** Custom label for the done action. */
  doneLabel?: string;
  /** Called when user clicks Done (defaults to closing the popover) */
  onDone?: () => void;
  /** Popover alignment relative to trigger */
  align?: PopoverAlign;
  /** Filter field content */
  children: ReactNode;
  className?: string;
}

export const FilterPopover = ({
  hasActiveFilters,
  triggerLabel,
  onReset,
  doneLabel,
  onDone,
  align = "bottom-right",
  children,
  className,
}: FilterPopoverProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useTranslation("common");

  const handleReset = () => {
    onReset();
    setIsOpen(false);
  };

  const handleDone = () => {
    onDone?.();
    setIsOpen(false);
  };

  const triggerClass = [
    styles.trigger,
    hasActiveFilters ? styles.triggerActive : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const label = triggerLabel ?? t("filter.label", "篩選");
  const side = align === "left" || align === "right" ? align : align.startsWith("top") ? "top" : "bottom";
  const edge = align.endsWith("-right") ? "end" : align.endsWith("-left") ? "start" : "center";

  return (
    <Popover
      label={label}
      open={isOpen}
      onOpenChange={setIsOpen}
      side={side}
      align={edge}
      trigger={
        <IconButton label={label} kind="ghost" tooltip={false} className={triggerClass}>
          <Filter size={16} />
        </IconButton>
      }
    >
      <div className={styles.fields}>{children}</div>
      <div className={styles.actions}>
        <Button kind="secondary" onClick={handleReset}>{t("filter.reset", "重設")}</Button>
        <Button kind="primary" onClick={handleDone}>{doneLabel ?? t("filter.done", "完成")}</Button>
      </div>
    </Popover>
  );
};
