import type { MouseEventHandler, ReactNode, Ref } from "react";
import { Search } from "@popcornt/ui";
import { Link } from "react-router-dom";
import styles from "./FlushToolbar.module.scss";

type ContentProps = { children: ReactNode };

export function FlushToolbar({ children, label }: ContentProps & { label: string }) {
  return <nav aria-label={label} className={styles.toolbar}>{children}</nav>;
}

/** The product mark at the start of the bar; with `to` it links home under `label`. */
export function ToolbarBrand({ children, to, label, className }: ContentProps & { to?: string; label?: string; className?: string }) {
  const classes = className ? styles.brand + " " + className : styles.brand;
  if (to === undefined) return <div className={classes}>{children}</div>;
  return <Link className={classes} to={to} aria-label={label}>{children}</Link>;
}

type ToolbarSegmentProps = ContentProps & {
  className?: string;
  selected?: boolean;
  square?: boolean;
  disabled?: boolean;
  to?: string;
  ref?: Ref<HTMLButtonElement>;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick?: MouseEventHandler<HTMLElement>;
  tabIndex?: number;
  "aria-label"?: string;
  "aria-expanded"?: boolean;
  "aria-haspopup"?: "menu" | "dialog" | "listbox";
  "aria-controls"?: string;
  "aria-pressed"?: boolean;
  "aria-busy"?: boolean;
  title?: string;
} & { [data: `data-${string}`]: string | undefined };

export function ToolbarSegment({ children, className, selected, square, disabled, to, ref, buttonRef, onClick, ...props }: ToolbarSegmentProps) {
  const attributes = {
    ...props,
    className: [styles.segment, className].filter(Boolean).join(" "),
    "aria-current": selected ? "page" as const : undefined,
    "data-square": square || undefined,
  };
  if (to !== undefined) {
    return (
      <Link {...attributes} to={to} onClick={(event) => {
        if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          onClick?.(event);
        }
      }}>
        {children}
      </Link>
    );
  }
  return <button ref={buttonRef ?? ref} {...attributes} type="button" disabled={disabled} onClick={onClick}>{children}</button>;
}

export function ToolbarDivider() {
  return <span aria-hidden="true" className={styles.divider} />;
}

export function ToolbarSpacer() {
  return <span aria-hidden="true" className={styles.spacer} />;
}

/** A search field as tall as the bar, with no box of its own; `label` names it and is its placeholder. */
export function ToolbarSearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className={styles.search}>
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={label} value={value}
        onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
