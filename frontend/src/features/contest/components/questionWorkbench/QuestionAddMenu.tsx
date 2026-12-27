import { Fragment, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { Button, ChevronDown } from "@popcornt/ui";
import { QuestionListAddButton } from "@/features/contest/components/questionList/QuestionListRail";
import styles from "./QuestionAddMenu.module.scss";

export interface QuestionAddMenuItem<Id extends string = string> {
  id: Id;
  label: string;
  hint?: string;
  icon: ComponentType<{ size?: number }>;
  /** Starts a new section of the menu, after a divider. */
  divided?: boolean;
}

/** The question list's add button and the menu it opens. */
export function QuestionAddMenu<Id extends string>({
  label,
  items,
  onPick,
  trigger = "navigation",
  valueIcon: ValueIcon,
  disabled = false,
  fullWidth = false,
}: {
  label: string;
  items: QuestionAddMenuItem<Id>[] | (() => QuestionAddMenuItem<Id>[]);
  onPick(id: Id): void;
  trigger?: "navigation" | "toolbar" | "select";
  valueIcon?: ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  const toolbar = trigger !== "select";
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const entries = Array.from(wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    entries[0]?.focus({ preventScroll: true });
    const handleOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (entries.length && ["Home", "End", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const current = entries.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? entries.length - 1
          : (current + (event.key === "ArrowUp" ? -1 : 1) + entries.length) % entries.length;
        entries[next].focus();
      }
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div
      ref={wrapRef}
      className={[styles.menuWrap, fullWidth ? styles.menuWrapFull : "", toolbar ? styles.menuWrapBar : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {toolbar ? (
        <QuestionListAddButton
          label={label}
          popup="menu"
          navigation={trigger === "navigation"}
          open={open}
          disabled={disabled}
          buttonRef={triggerRef}
          onClick={() => setOpen((prev) => !prev)}
        />
      ) : (
        <Button kind={fullWidth ? "primary" : "secondary"} fullWidth={fullWidth} justify="between"
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={styles.menuTriggerLabel}>
            {ValueIcon && <ValueIcon size={15} aria-hidden={true} />}
            <span>{label}</span>
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </Button>
      )}

      {/* Keep menu items inside ExamEditGuard so they cannot bypass its edit check. */}
      {open && !disabled && (
        <div role="menu" aria-label={label} className={styles.menuPopover}>
          {(typeof items === "function" ? items() : items).map(({ id, label: itemLabel, hint, icon: Icon, divided }) => (
            <Fragment key={id}>
              {divided && <div className={styles.menuDivider} role="separator" />}
              <Button kind="ghost" flush fullWidth
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-label={itemLabel}
                className={styles.menuItem}
                onClick={() => {
                  setOpen(false);
                  onPick(id);
                }}
              >
                <span className={styles.menuItemIcon} aria-hidden="true">
                  <Icon size={15} />
                </span>
                <span className={styles.menuItemCopy} aria-hidden="true">
                  <span className={styles.menuItemTitle}>{itemLabel}</span>
                  {hint && <span className={styles.menuItemHint}>{hint}</span>}
                </span>
              </Button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
