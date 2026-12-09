import { Fragment, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { QuestionListAddButton } from "@/features/contest/components/questionList/QuestionListRail";
import styles from "./QuestionAddMenu.module.scss";

export interface QuestionAddMenuItem {
  id: string;
  label: string;
  hint?: string;
  icon: ComponentType<{ size?: number }>;
  /** Starts a new section of the menu, after a divider. */
  divided?: boolean;
}

/** The question list's add button and the menu it opens. */
export function QuestionAddMenu({
  label,
  items,
  onPick,
}: {
  label: string;
  items: QuestionAddMenuItem[];
  onPick(id: string): void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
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
    <div ref={wrapRef} className={`${styles.menuWrap} ${styles.menuWrapBar}`}>
      <QuestionListAddButton
        label={label}
        popup="menu"
        open={open}
        navigation
        buttonRef={triggerRef}
        onClick={() => setOpen((prev) => !prev)}
      />
      {open && (
        <div role="menu" aria-label={label} className={styles.menuPopover}>
          {items.map(({ id, label: itemLabel, hint, icon: Icon, divided }) => (
            <Fragment key={id}>
              {divided && <div className={styles.menuDivider} role="separator" />}
              <button
                type="button"
                role="menuitem"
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
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
