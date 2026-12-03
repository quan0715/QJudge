import type { MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router-dom";
import styles from "./FlushToolbar.module.scss";

type ContentProps = { children: ReactNode };

export function FlushToolbar({ children, label }: ContentProps & { label: string }) {
  return <nav aria-label={label} className={styles.toolbar}>{children}</nav>;
}

export function ToolbarBrand({ children }: ContentProps) {
  return <div className={styles.brand}>{children}</div>;
}

type ToolbarSegmentProps = ContentProps & {
  className?: string;
  selected?: boolean;
  square?: boolean;
  to?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  "aria-label"?: string;
};

export function ToolbarSegment({ children, className, selected, square, to, onClick, ...props }: ToolbarSegmentProps) {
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
  return <button {...attributes} type="button" onClick={onClick}>{children}</button>;
}

export function ToolbarDivider() {
  return <span aria-hidden="true" className={styles.divider} />;
}

export function ToolbarSpacer() {
  return <span aria-hidden="true" className={styles.spacer} />;
}
